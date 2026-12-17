package com.sabak.simontok

import android.os.Handler
import android.os.Looper
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.MultipartBody
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.SocketTimeoutException
import java.net.URLEncoder
import java.security.MessageDigest
import java.text.NumberFormat
import java.util.Locale
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

internal class SessionExpiredException : IOException("Sesi login habis. Silakan login ulang.")

internal inline fun <T> withSessionRetry(
    token: String,
    refresh: () -> UserSession,
    request: (String) -> T
): T = try {
    request(token)
} catch (_: SessionExpiredException) {
    request(refresh().accessToken)
}

// R2 prefixes its checksum with the sanitized uploaded_at. Push uses the ISO
// timestamp instead. Never treat two different checksums as interchangeable.
private val snapshotId = Regex("""^(.+)-[0-9a-f]{12}$""")
private val utcUpload = Regex("""^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d+))?(?:Z|\+00:00)$""")

private fun utcVersion(value: String): String? {
    val match = utcUpload.matchEntire(value) ?: return null
    return match.groupValues[1] + "." + match.groupValues[2].trimEnd('0')
}

internal fun snapshotMatchesUpload(snapshot: String, uploadedAt: String): Boolean {
    val prefix = snapshotId.matchEntire(snapshot)?.groupValues?.get(1) ?: return false
    val stamp = utcVersion(uploadedAt) ?: return false
    val base = stamp.trimEnd('.').replace(':', '-')
    return prefix == base + "-00-00" || prefix == base + "Z" ||
        prefix == uploadedAt.replace(':', '-').replace('+', '-')
}

internal fun manifestMatches(version: String, source: String, required: String?): Boolean {
    if (required.isNullOrBlank() || required == version) return true
    val timestamp = utcVersion(required) ?: return false
    return timestamp == utcVersion(source)
}

internal fun latestDebtVersion(
    username: String,
    signal: () -> String?,
    latest: (String?) -> String?,
    readableRows: () -> String?,
    fingerprint: () -> String?
): String? {
    fun probe(read: () -> String?): String? = try {
        read()?.takeIf { it.isNotBlank() && it != "null" }
    } catch (expired: SessionExpiredException) {
        throw expired
    } catch (_: Exception) {
        null
    }

    val published = probe(signal)
    // The unfiltered maximum includes every alias visible under the same RLS policy.
    val visible = probe { latest(null) } ?: if (!isSuperUser(username)) {
        usernameToPetugasCandidates(username).mapNotNull { name -> probe { latest(name) } }.maxOrNull()
    } else null
    if (published != null && visible != null && snapshotMatchesUpload(published, visible)) return published
    return listOfNotNull(published, visible).maxOrNull() ?: probe(readableRows) ?: probe(fingerprint)
}

class SupabaseApi {
    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .writeTimeout(20, TimeUnit.SECONDS)
        .retryOnConnectionFailure(true)
        .build()
    private val loginClient = client.newBuilder()
        .callTimeout(20, TimeUnit.SECONDS)
        .build()
    private val snapshotClient = client.newBuilder()
        .readTimeout(90, TimeUnit.SECONDS)
        .callTimeout(120, TimeUnit.SECONDS)
        .build()
    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()
    private val mainHandler = Handler(Looper.getMainLooper())
    private val pageSize = 1000
    private val appVersionHeader = BuildConfig.VERSION_NAME

    fun fetchPremiumBillingStatus(accessToken: String): PremiumBillingStatus {
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/rpc/get_my_premium_billing_status")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .post("{}".toRequestBody(jsonMediaType))
            .build()
        client.newCall(request).execute().use { response ->
            if (response.code == 401) throw BillingSessionExpired()
            if (!response.isSuccessful) throw IOException("Status pembayaran belum dapat diperiksa. Hubungi admin atau coba lagi.")
            return JSONObject(response.body?.string().orEmpty()).toPremiumBillingStatus()
        }
    }

    fun fetchAppRelease(): AppRelease {
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/monitoring_app_releases?select=latest_version,minimum_version,download_url,message,force_update&id=eq.android&limit=1")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Accept", "application/json")
            .get()
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException("Gagal memeriksa versi aplikasi.")
            val rows = JSONArray(body)
            if (rows.length() == 0) return AppRelease()
            val item = rows.getJSONObject(0)
            return AppRelease(
                latestVersion = item.optString("latest_version"),
                minimumVersion = item.optString("minimum_version"),
                downloadUrl = item.optString("download_url"),
                message = item.optString("message"),
                forceUpdate = item.optBoolean("force_update", false)
            )
        }
    }

    fun subscribeDebtUpdateSignal(
        accessToken: String,
        onUpdate: (String) -> Unit,
        onStatus: (String) -> Unit = {}
    ): RealtimeDebtSignalSubscription {
        return RealtimeDebtSignalSubscription(client, accessToken, onUpdate, onStatus).also { it.start() }
    }

    fun login(username: String, password: String, callback: (Result<UserSession>) -> Unit) {
        val normalizedUsername = username.trim().lowercase(Locale.US)
        val email = "$normalizedUsername@${BuildConfig.USERNAME_EMAIL_DOMAIN}"
        val payload = JSONObject()
            .put("email", email)
            .put("password", password)
            .toString()

        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/auth/v1/token?grant_type=password")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Content-Type", "application/json")
            .post(payload.toRequestBody(jsonMediaType))
            .build()

        enqueueLogin(request, normalizedUsername, callback, attempt = 0)
    }

    private fun enqueueLogin(
        request: Request,
        normalizedUsername: String,
        callback: (Result<UserSession>) -> Unit,
        attempt: Int
    ) {
        loginClient.newCall(request).enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) {
                if (attempt == 0) {
                    mainHandler.postDelayed(
                        { enqueueLogin(request, normalizedUsername, callback, attempt + 1) },
                        600L
                    )
                    return
                }
                val message = if (e is SocketTimeoutException) {
                    "Koneksi ke server terlalu lambat. Silakan coba lagi."
                } else {
                    "Tidak bisa terhubung ke server. Periksa internet lalu coba lagi."
                }
                post(callback, Result.failure(IOException(message, e)))
            }

            override fun onResponse(call: Call, response: Response) {
                response.use {
                    val body = it.body?.string().orEmpty()
                    if (!it.isSuccessful) {
                        val retryable = it.code == 408 || it.code >= 500
                        if (attempt == 0 && retryable) {
                            mainHandler.postDelayed(
                                { enqueueLogin(request, normalizedUsername, callback, attempt + 1) },
                                600L
                            )
                            return
                        }
                        val message = when (it.code) {
                            400, 401 -> "Username atau password salah."
                            429 -> "Terlalu banyak percobaan login. Tunggu sebentar lalu coba lagi."
                            in 500..599 -> "Server sedang sibuk. Silakan coba lagi."
                            else -> "Login belum dapat diproses (kode ${it.code})."
                        }
                        post(callback, Result.failure(IOException(message)))
                        return
                    }

                    val json = runCatching { JSONObject(body) }.getOrElse { error ->
                        post(callback, Result.failure(IOException("Jawaban server tidak valid. Silakan coba lagi.", error)))
                        return
                    }
                    val accessToken = json.optString("access_token")
                    val refreshToken = json.optString("refresh_token")
                    if (accessToken.isBlank()) {
                        post(callback, Result.failure(IOException("Token login tidak diterima. Silakan coba lagi.")))
                        return
                    }

                    post(
                        callback,
                        Result.success(
                            UserSession(
                                username = normalizedUsername.uppercase(Locale.US),
                                accessToken = accessToken,
                                refreshToken = refreshToken
                            )
                        )
                    )
                }
            }
        })
    }

    fun refreshSession(session: UserSession): UserSession {
        if (session.refreshToken.isBlank()) throw SessionExpiredException()
        val payload = JSONObject()
            .put("refresh_token", session.refreshToken)
            .toString()
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/auth/v1/token?grant_type=refresh_token")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Content-Type", "application/json")
            .post(payload.toRequestBody(jsonMediaType))
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (response.code == 400 || response.code == 401) throw SessionExpiredException()
            if (!response.isSuccessful) throw IOException("Sesi belum dapat diperbarui. Periksa koneksi lalu coba lagi.")
            val json = runCatching { JSONObject(body) }
                .getOrElse { throw IOException("Jawaban server tidak valid saat memperbarui sesi.", it) }
            val accessToken = json.optString("access_token")
            val refreshToken = json.optString("refresh_token", session.refreshToken)
            if (accessToken.isBlank()) throw SessionExpiredException()
            return session.copy(accessToken = accessToken, refreshToken = refreshToken)
        }
    }

    fun registerPushToken(accessToken: String, username: String, token: String, deviceId: String) {
        if (token.isBlank()) return
        val payload = JSONObject()
            .put("p_token", token)
            .put("p_username", username.uppercase(Locale.US))
            .put("p_device_id", deviceId)
            .toString()
        callPushTokenRpc(accessToken, "register_monitoring_push_token", payload)
    }

    fun unregisterPushToken(accessToken: String, token: String) {
        if (token.isBlank()) return
        val payload = JSONObject().put("p_token", token).toString()
        callPushTokenRpc(accessToken, "unregister_monitoring_push_token", payload)
    }

    fun reportMonitoringDevice(accessToken: String, username: String, deviceId: String) {
        val payload = JSONObject()
            .put("p_username", username.uppercase(Locale.US))
            .put("p_device_id", deviceId)
            .put("p_app_version", BuildConfig.VERSION_NAME)
            .toString()
        callPushTokenRpc(accessToken, "report_monitoring_device", payload)
    }

    fun acknowledgeMonitoringSync(
        accessToken: String,
        username: String,
        deviceId: String,
        dataVersion: String?
    ) {
        val payload = JSONObject()
            .put("p_username", username.uppercase(Locale.US))
            .put("p_device_id", deviceId)
            .put("p_app_version", BuildConfig.VERSION_NAME)
            .put("p_data_version", dataVersion.orEmpty())
            .toString()
        callPushTokenRpc(accessToken, "acknowledge_monitoring_sync", payload)
    }

    private fun callPushTokenRpc(accessToken: String, functionName: String, payload: String) {
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/rpc/$functionName")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Content-Type", "application/json")
            .post(payload.toRequestBody(jsonMediaType))
            .build()
        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (response.code == 401) throw SessionExpiredException()
            if (!response.isSuccessful) throw IOException("Gagal mendaftarkan notifikasi perangkat: $body")
        }
    }

    fun fetchRemainingCustomers(accessToken: String, username: String): List<CustomerDebt> {
        if (isSuperUser(username)) {
            return fetchAllRemainingCustomers(accessToken)
        }
        val candidates = usernameToPetugasCandidates(username)
        val rows = linkedMapOf<String, CustomerDebt>()
        candidates.forEach { petugas ->
            fetchRemainingCustomersInternal(accessToken, petugas).forEach { row ->
                rows[row.idpel] = row
            }
        }
        return rows.values.toList()
    }

    fun fetchLatestDebtUploadAt(accessToken: String, username: String): String? =
        latestDebtVersion(
            username,
            signal = { fetchDebtUpdateSignal(accessToken) },
            latest = { fetchLatestDebtUploadAtForPetugas(accessToken, it) },
            readableRows = { fetchLatestDebtUploadAtFromReadableRows(accessToken, username) },
            fingerprint = { fetchReadableDebtFingerprint(accessToken, username) }
        )

    fun buildDebtFingerprint(rows: List<CustomerDebt>): String? {
        if (rows.isEmpty()) return null
        val latestUpload = rows.mapNotNull { it.uploadedAt.ifBlank { null } }.maxOrNull()
        if (!latestUpload.isNullOrBlank()) return latestUpload
        val count = rows.size
        val total = rows.sumOf { it.rptag }.toLong()
        val ids = rows.asSequence().map { it.idpel }.sorted().take(5).joinToString("-")
        return "rows:$count-total:$total-ids:$ids"
    }

    private fun fetchLatestDebtUploadAtFromReadableRows(accessToken: String, username: String): String? {
        val rows = if (isSuperUser(username)) {
            fetchRemainingCustomersInternal(accessToken, petugas = null)
        } else {
            val merged = linkedMapOf<String, CustomerDebt>()
            usernameToPetugasCandidates(username).forEach { petugas ->
                fetchRemainingCustomersInternal(accessToken, petugas).forEach { row ->
                    merged[row.idpel] = row
                }
            }
            merged.values.toList()
        }
        return rows.mapNotNull { it.uploadedAt.ifBlank { null } }.maxOrNull()
    }

    private fun fetchReadableDebtFingerprint(accessToken: String, username: String): String? {
        val rows = if (isSuperUser(username)) {
            fetchRemainingCustomersFingerprintRows(accessToken, petugas = null)
        } else {
            val merged = linkedMapOf<String, CustomerDebt>()
            usernameToPetugasCandidates(username).forEach { petugas ->
                fetchRemainingCustomersFingerprintRows(accessToken, petugas).forEach { row ->
                    merged[row.idpel] = row
                }
            }
            merged.values.toList()
        }
        return buildDebtFingerprint(rows)
    }

    fun fetchAllRemainingCustomers(accessToken: String, onPage: (Int) -> Unit = {}): List<CustomerDebt> {
        return try {
            fetchRemainingCustomersInternal(accessToken, petugas = null, onPage = onPage)
        } catch (error: SessionExpiredException) {
            throw error
        } catch (_: Throwable) {
            fetchPrintRemainingCustomers(accessToken, onPage)
        }
    }

    fun fetchOfflineSyncData(
        accessToken: String,
        currentVersion: String? = null,
        requiredVersion: String? = null,
        onOwnReady: (OfflineSyncData) -> Unit = {},
        onPage: (count: Int, meters: Map<String, ReceiptMeter>) -> Unit = { _, _ -> }
    ): OfflineSyncData {
        if (BuildConfig.OFFLINE_SNAPSHOT_URL.isNotBlank()) {
            try {
                return fetchOfflineSnapshot(
                    accessToken = accessToken,
                    currentVersion = currentVersion,
                    requiredVersion = requiredVersion,
                    onOwnReady = onOwnReady,
                    onPage = onPage
                )
            } catch (error: SessionExpiredException) {
                throw error
            } catch (_: Throwable) {
                // Cloudflare is an acceleration layer. Supabase remains the safe fallback.
            }
        }
        return fetchOfflineSyncDataFromSupabase(accessToken, onPage)
    }

    private fun fetchOfflineSyncDataFromSupabase(
        accessToken: String,
        onPage: (count: Int, meters: Map<String, ReceiptMeter>) -> Unit
    ): OfflineSyncData {
        val rows = linkedMapOf<String, CustomerDebt>()
        val meters = linkedMapOf<String, ReceiptMeter>()
        var offset = 0

        while (true) {
            val page = fetchOfflineSyncPage(accessToken, offset)
            if (page.isEmpty()) break

            val previousCount = rows.size
            val pageMeters = linkedMapOf<String, ReceiptMeter>()
            page.forEach { item ->
                rows[item.row.idpel] = item.row
                item.meter?.let { meter ->
                    meters[meter.idpel] = meter
                    pageMeters[meter.idpel] = meter
                }
            }
            if (page.size == pageSize && rows.size == previousCount) {
                throw IOException("Server mengirim halaman sinkronisasi yang berulang.")
            }
            if (rows.size > 50_000) {
                throw IOException("Jumlah data sinkronisasi melewati batas pengaman.")
            }

            onPage(rows.size, pageMeters)
            if (page.size < pageSize) break
            offset += page.size
        }

        return OfflineSyncData(rows.values.toList(), meters)
    }

    private fun fetchOfflineSnapshot(
        accessToken: String,
        currentVersion: String?,
        requiredVersion: String?,
        onOwnReady: (OfflineSyncData) -> Unit,
        onPage: (count: Int, meters: Map<String, ReceiptMeter>) -> Unit
    ): OfflineSyncData {
        val baseUrl = BuildConfig.OFFLINE_SNAPSHOT_URL.trim().trimEnd('/')
        val manifestRequestBuilder = Request.Builder()
            .url("$baseUrl/v1/manifest")
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("Accept", "application/json")
        if (requiredVersion.isNullOrBlank() && !currentVersion.isNullOrBlank()) {
            manifestRequestBuilder.addHeader("If-None-Match", "\"$currentVersion\"")
        }
        val manifestJson = snapshotClient.newCall(manifestRequestBuilder.build()).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (response.code == 401) throw SessionExpiredException()
            if (response.code == 304) return OfflineSyncData(
                rows = emptyList(),
                meters = emptyMap(),
                dataVersion = currentVersion,
                notModified = true
            )
            if (!response.isSuccessful) throw IOException("Snapshot offline belum tersedia.")
            JSONObject(body)
        }
        val version = manifestJson.optString("version").ifBlank {
            throw IOException("Versi snapshot offline tidak valid.")
        }
        if (!manifestMatches(version, manifestJson.optString("sourceVersion"), requiredVersion)) {
            throw IOException("Snapshot terbaru masih disiapkan.")
        }
        if (!currentVersion.isNullOrBlank() && version == currentVersion) {
            return OfflineSyncData(
                rows = emptyList(),
                meters = emptyMap(),
                dataVersion = version,
                notModified = true
            )
        }

        val legacyPath = manifestJson.optString("downloadPath")
        val legacySha256 = manifestJson.optString("sha256")
        val legacyCount = manifestJson.optInt("count", -1)
        val manifest = OfflineSnapshotManifest(
            version = version,
            ownPath = manifestJson.optString("ownDownloadPath").ifBlank { legacyPath },
            ownSha256 = manifestJson.optString("ownSha256").ifBlank { legacySha256 },
            ownCount = if (manifestJson.has("ownCount")) manifestJson.optInt("ownCount", -1) else legacyCount,
            allPath = manifestJson.optString("allDownloadPath").ifBlank { legacyPath },
            allSha256 = manifestJson.optString("allSha256").ifBlank { legacySha256 },
            allCount = if (manifestJson.has("allCount")) manifestJson.optInt("allCount", -1) else legacyCount
        )

        val ownData = fetchOfflineSnapshotPackage(
            baseUrl = baseUrl,
            accessToken = accessToken,
            version = manifest.version,
            downloadPath = manifest.ownPath,
            expectedSha256 = manifest.ownSha256,
            expectedCount = manifest.ownCount
        )
        onPage(ownData.rows.size, ownData.meters)
        onOwnReady(ownData)

        if (manifest.ownPath == manifest.allPath && manifest.ownSha256 == manifest.allSha256) {
            return ownData
        }

        val allData = fetchOfflineSnapshotPackage(
            baseUrl = baseUrl,
            accessToken = accessToken,
            version = manifest.version,
            downloadPath = manifest.allPath,
            expectedSha256 = manifest.allSha256,
            expectedCount = manifest.allCount
        )
        onPage(allData.rows.size, allData.meters)
        return allData
    }

    private fun fetchOfflineSnapshotPackage(
        baseUrl: String,
        accessToken: String,
        version: String,
        downloadPath: String,
        expectedSha256: String,
        expectedCount: Int
    ): OfflineSyncData {
        if (!downloadPath.startsWith("/v1/snapshot")) {
            throw IOException("Alamat snapshot offline tidak valid.")
        }

        val snapshotRequest = Request.Builder()
            .url("$baseUrl$downloadPath")
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("Accept", "application/json")
            .build()
        val rawSnapshot = snapshotClient.newCall(snapshotRequest).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (response.code == 401) throw SessionExpiredException()
            if (!response.isSuccessful) throw IOException("Paket offline tidak dapat diunduh.")
            body
        }
        if (expectedSha256.isNotBlank() && sha256(rawSnapshot) != expectedSha256.lowercase(Locale.US)) {
            throw IOException("Paket offline rusak atau belum lengkap.")
        }

        val payload = JSONObject(rawSnapshot)
        if (payload.optInt("schemaVersion", 0) != 1) {
            throw IOException("Format paket offline belum didukung aplikasi ini.")
        }
        val array = payload.optJSONArray("rows") ?: JSONArray()
        if (array.length() > 50_000) throw IOException("Jumlah data sinkronisasi melewati batas pengaman.")
        if (expectedCount >= 0 && array.length() != expectedCount) {
            throw IOException("Jumlah data paket offline tidak lengkap.")
        }

        val rows = linkedMapOf<String, CustomerDebt>()
        val meters = linkedMapOf<String, ReceiptMeter>()
        repeat(array.length()) { index ->
            val item = array.getJSONObject(index)
            val row = item.toCustomerDebt()
            if (row.idpel.isNotBlank()) {
                rows[row.idpel] = row
                val standAwal = item.optString("stand_awal")
                val standAkhir = item.optString("stand_akhir")
                if (standAwal.isNotBlank() || standAkhir.isNotBlank()) {
                    meters[row.idpel] = ReceiptMeter(row.idpel, standAwal, standAkhir)
                }
            }
        }
        return OfflineSyncData(rows.values.toList(), meters, version)
    }

    private fun sha256(value: String): String {
        return MessageDigest.getInstance("SHA-256")
            .digest(value.toByteArray(Charsets.UTF_8))
            .joinToString("") { byte -> "%02x".format(byte.toInt() and 0xff) }
    }

    private fun fetchRemainingCustomersInternal(
        accessToken: String,
        petugas: String?,
        onPage: (Int) -> Unit = {}
    ): List<CustomerDebt> {
        val allRows = mutableListOf<CustomerDebt>()
        var offset = 0

        while (true) {
            val page = fetchRemainingCustomersPage(accessToken, offset, petugas)
            allRows.addAll(page)
            onPage(allRows.size)
            if (page.size < pageSize) break
            offset += pageSize
        }

        return allRows
    }

    private fun fetchRemainingCustomersFingerprintRows(accessToken: String, petugas: String?): List<CustomerDebt> {
        val petugasFilter = petugas?.let { "&petugas=eq.${encodeQueryValue(it)}" }.orEmpty()
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/monitoring_remaining_customers?select=petugas,idpel,nama,tarif,daya,alamat,lembar,kolok,koked,rptag&report_id=eq.main$petugasFilter&order=idpel.asc")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Accept", "application/json")
            .addHeader("Range-Unit", "items")
            .addHeader("Range", "0-999")
            .get()
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException(appUpdateMessage(body, "Gagal mengecek update data tunggakan."))
            val array = JSONArray(body)
            return List(array.length()) { index -> array.getJSONObject(index).toCustomerDebt() }
        }
    }

    fun fetchReceiptMeter(accessToken: String, idpel: String): ReceiptMeter? {
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/monitoring_receipt_meters?select=idpel,stand_awal,stand_akhir&report_id=eq.main&idpel=eq.$idpel&limit=1")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Accept", "application/json")
            .get()
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException("Gagal mengambil stand meter.")
            val array = JSONArray(body)
            if (array.length() == 0) return null
            val item = array.getJSONObject(0)
            return ReceiptMeter(
                idpel = item.optString("idpel"),
                standAwal = item.optString("stand_awal"),
                standAkhir = item.optString("stand_akhir")
            )
        }
    }

    internal fun fetchTitikMeterWorkOrders(accessToken: String): List<TitikMeterWorkOrder> {
        val payload = JSONObject().put("action", "mobileOrders").toString()
        val request = Request.Builder()
            .url("${BuildConfig.TITIK_METER_URL}/functions/v1/operations")
            .addHeader("apikey", BuildConfig.TITIK_METER_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Content-Type", "application/json")
            .post(payload.toRequestBody(jsonMediaType))
            .build()
        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            val serverError = runCatching { JSONObject(body).optString("error") }.getOrNull().orEmpty()
            if (response.code == 401 && serverError == "Masuk kembali.") throw SessionExpiredException()
            if (!response.isSuccessful) throw IOException(serverError.ifBlank { "WO Titik Meter belum dapat dimuat." })
            val array = JSONObject(body).optJSONArray("orders") ?: JSONArray()
            return List(array.length()) { index ->
                val item = array.getJSONObject(index)
                TitikMeterWorkOrder(
                    id = item.getString("id"),
                    projectId = "titik-meter",
                    projectCode = item.optString("meter"),
                    projectName = "Titik Meter",
                    workOrderNumber = "WO-${item.optLong("number").toString().padStart(5, '0')}",
                    meterNumber = item.optString("idpel"),
                    idpel = item.optString("idpel"),
                    customerName = item.optString("name"),
                    address = item.optString("address"),
                    status = item.optString("status", "assigned"),
                    scheduledDate = "",
                    updatedAt = item.optString("created_at"),
                    version = item.optInt("version", 1),
                    sortNo = item.optInt("sort_no", 0),
                    reason = item.optString("reason")
                )
            }
        }
    }

    internal fun uploadTitikMeterPhoto(
        accessToken: String,
        capture: TitikMeterCapture,
        workOrder: TitikMeterWorkOrder,
        kind: String,
        bytes: ByteArray
    ) {
        val body = MultipartBody.Builder().setType(MultipartBody.FORM)
            .addFormDataPart("wo", capture.workOrderId)
            .addFormDataPart("submission", capture.id)
            .addFormDataPart("kind", kind)
            .addFormDataPart("version", workOrder.version.toString())
            .addFormDataPart("captured", capture.capturedAt)
            .addFormDataPart("file", "$kind.jpg", bytes.toRequestBody("image/jpeg".toMediaType()))
            .build()
        val request = Request.Builder()
            .url("${BuildConfig.TITIK_METER_URL}/functions/v1/operations")
            .addHeader("apikey", BuildConfig.TITIK_METER_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .post(body)
            .build()
        client.newCall(request).execute().use { response ->
            val responseBody = response.body?.string().orEmpty()
            val result = runCatching { JSONObject(responseBody) }.getOrNull()
            val serverError = result?.optString("error").orEmpty()
            if (response.code == 401 && serverError == "Masuk kembali.") throw SessionExpiredException()
            if (!response.isSuccessful || result?.optBoolean("ready") != true) {
                throw IOException(serverError.ifBlank { "Unggahan foto rumah belum dikonfirmasi." })
            }
        }
    }

    internal fun submitTitikMeterCapture(accessToken: String, capture: TitikMeterCapture, workOrder: TitikMeterWorkOrder) {
        val payload = JSONObject()
            .put("action", "mobileSubmit")
            .put("wo", capture.workOrderId)
            .put("submission", capture.id)
            .put("version", workOrder.version)
            .put("point", JSONObject()
                .put("lat", capture.latitude)
                .put("lng", capture.longitude)
                .put("accuracy", capture.accuracy)
                .put("captured", capture.capturedAt)
                .put("locked", capture.lockedAt)
                .put("ageMs", capture.ageMs)
                .put("precise", capture.precise)
                .put("mock", capture.mock))
            .toString()
        val request = Request.Builder()
            .url("${BuildConfig.TITIK_METER_URL}/functions/v1/operations")
            .addHeader("apikey", BuildConfig.TITIK_METER_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Content-Type", "application/json")
            .post(payload.toRequestBody(jsonMediaType))
            .build()
        client.newCall(request).execute().use { response ->
            val responseBody = response.body?.string().orEmpty()
            val result = runCatching { JSONObject(responseBody) }.getOrNull()
            val serverError = result?.optString("error").orEmpty()
            if (response.code == 401 && serverError == "Masuk kembali.") throw SessionExpiredException()
            if (!response.isSuccessful || result?.optBoolean("ok") != true) {
                throw IOException(serverError.ifBlank { "Penyimpanan WO belum dikonfirmasi." })
            }
        }
    }

    fun fetchReceiptMeters(accessToken: String, onPage: (Int) -> Unit = {}): Map<String, ReceiptMeter> {
        val meters = mutableMapOf<String, ReceiptMeter>()
        var offset = 0
        while (true) {
            val page = fetchReceiptMetersPage(accessToken, offset)
            page.forEach { meters[it.idpel] = it }
            onPage(meters.size)
            if (page.size < pageSize) break
            offset += pageSize
        }
        return meters
    }

    fun fetchRemainingCustomerByIdpel(accessToken: String, idpel: String): CustomerDebt? {
        val normalizedIdpel = normalizeIdpel(idpel)
        runCatching { fetchPrintCustomerByIdpel(accessToken, normalizedIdpel) }
            .getOrNull()
            ?.let { return it }

        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/monitoring_remaining_customers?select=petugas,idpel,nama,tarif,daya,alamat,lembar,kolok,koked,rptag,uploaded_at&report_id=eq.main&idpel=eq.$normalizedIdpel&limit=1")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Accept", "application/json")
            .get()
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException("IDPEL tidak bisa dicari.")
            val array = JSONArray(body)
            if (array.length() == 0) return null
            return array.getJSONObject(0).toCustomerDebt()
        }
    }

    fun fetchPremiumStatus(accessToken: String, deviceId: String): PremiumStatus {
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/rpc/get_my_premium_access")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Accept", "application/json")
            .post(JSONObject().put("p_device_id", deviceId).toString().toRequestBody(jsonMediaType))
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (response.code == 401) throw SessionExpiredException()
            if (!response.isSuccessful) throw IOException("Gagal memeriksa aktivasi premium. Pastikan migrasi aktivasi perangkat sudah diterapkan.")
            return JSONObject(body).toPremiumAccessStatus(deviceId)
        }
    }

    fun fetchPremiumStatus(accessToken: String, username: String, deviceId: String): PremiumStatus {
        if (isSuperUser(username)) return PremiumStatus(packageCode = "P3", activeUntil = "2099-12-31", deviceBound = true)
        return fetchPremiumStatus(accessToken, deviceId)
    }

    private fun currentUserIdFromToken(accessToken: String): String {
        val payload = accessToken.split(".").getOrNull(1) ?: throw IOException("Token tidak valid.")
        val json = String(android.util.Base64.decode(payload, android.util.Base64.URL_SAFE), Charsets.UTF_8)
        return JSONObject(json).optString("sub")
    }

    fun submitPremiumRequest(
        accessToken: String,
        username: String,
        packageCode: String,
        proofBytes: ByteArray,
        mimeType: String
    ) {
        val normalizedPackage = packageCode.uppercase(Locale.US)
        val safeUsername = username.lowercase(Locale.US).replace(Regex("[^a-z0-9._-]"), "_")
        val extension = if (mimeType.contains("png", ignoreCase = true)) "png" else "jpg"
        val proofPath = "$safeUsername/${System.currentTimeMillis()}-$normalizedPackage.$extension"
        val uploadRequest = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/storage/v1/object/premium-proofs/$proofPath")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Content-Type", mimeType)
            .post(proofBytes.toRequestBody(mimeType.toMediaType()))
            .build()

        client.newCall(uploadRequest).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException("Gagal upload bukti pembayaran: $body")
        }

        val payload = JSONObject()
            .put("username", username.uppercase(Locale.US))
            .put("package_code", normalizedPackage)
            .put("amount", premiumPackageAmount(normalizedPackage))
            .put("proof_path", proofPath)
            .toString()

        val insertRequest = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/monitoring_premium_requests")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Content-Type", "application/json")
            .addHeader("Prefer", "return=minimal")
            .post(payload.toRequestBody(jsonMediaType))
            .build()

        client.newCall(insertRequest).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException("Gagal mengirim pengajuan premium: $body")
        }
    }

    fun fetchPendingPremiumRequests(accessToken: String): List<PremiumAdminRequest> {
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/monitoring_premium_requests?select=id,user_id,username,package_code,amount,proof_path,created_at,request_type,requested_device_id,status&status=eq.pending&order=created_at.desc&limit=50")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .get()
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException("Gagal membaca pengajuan premium: $body")
            val rows = JSONArray(body)
            return List(rows.length()) { index ->
                val item = rows.getJSONObject(index)
                PremiumAdminRequest(
                    id = item.optString("id"),
                    userId = item.optString("user_id"),
                    username = item.optString("username"),
                    packageCode = item.optString("package_code"),
                    amount = item.optInt("amount"),
                    proofPath = item.optString("proof_path"),
                    createdAt = item.optString("created_at"),
                    requestType = item.optString("request_type", "premium"),
                    requestedDeviceId = item.optString("requested_device_id")
                )
            }
        }
    }

    fun createPremiumProofUrl(accessToken: String, proofPath: String): String {
        val safePath = proofPath.split('/').joinToString("/") { encodeQueryValue(it) }
        val payload = JSONObject().put("expiresIn", 600).toString()
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/storage/v1/object/sign/premium-proofs/$safePath")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("Content-Type", "application/json")
            .post(payload.toRequestBody(jsonMediaType))
            .build()
        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException("Gagal membuka bukti pembayaran: $body")
            val signedPath = JSONObject(body).optString("signedURL")
            if (signedPath.isBlank()) throw IOException("URL bukti pembayaran tidak diterima.")
            return if (signedPath.startsWith("http")) signedPath else "${BuildConfig.SUPABASE_URL}/storage/v1$signedPath"
        }
    }

    fun approvePremiumRequest(accessToken: String, request: PremiumAdminRequest): String {
        if (request.userId.isBlank()) throw IOException("User ID pengajuan kosong.")
        return if (request.requestType == "device_reset") {
            approvePremiumDeviceRequest(accessToken, request)
            "Device Premium ${request.username} berhasil diverifikasi."
        } else {
            val activeUntil = java.time.LocalDate.now().plusDays(30).toString()
            patchJson(
                accessToken,
                "monitoring_profiles?user_id=eq.${encodeQueryValue(request.userId)}",
                JSONObject()
                    .put("premium_package", request.packageCode)
                    .put("premium_active_until", activeUntil)
                    .put("premium_device_id", JSONObject.NULL)
                    .put("premium_device_bound_at", JSONObject.NULL)
                    .put("premium_updated_at", java.time.Instant.now().toString())
            )
            markPremiumRequestReviewed(accessToken, request.id, "approved", "Aktif sampai $activeUntil")
            "Premium ${request.username} aktif sampai $activeUntil."
        }
    }

    fun rejectPremiumRequest(accessToken: String, request: PremiumAdminRequest) {
        markPremiumRequestReviewed(accessToken, request.id, "rejected", "Ditolak admin melalui APK")
    }

    private fun approvePremiumDeviceRequest(accessToken: String, request: PremiumAdminRequest) {
        if (request.requestedDeviceId.isBlank()) throw IOException("Device ID pengajuan kosong.")
        patchJson(
            accessToken,
            "monitoring_profiles?user_id=eq.${encodeQueryValue(request.userId)}",
            JSONObject()
                .put("premium_device_id", request.requestedDeviceId)
                .put("premium_device_bound_at", java.time.Instant.now().toString())
                .put("premium_updated_at", java.time.Instant.now().toString())
        )
        markPremiumRequestReviewed(accessToken, request.id, "approved", "Device premium diganti admin melalui APK")
    }

    private fun markPremiumRequestReviewed(accessToken: String, requestId: String, status: String, note: String) {
        patchJson(
            accessToken,
            "monitoring_premium_requests?id=eq.${encodeQueryValue(requestId)}",
            JSONObject()
                .put("status", status)
                .put("reviewed_at", java.time.Instant.now().toString())
                .put("reviewed_by", currentUserIdFromToken(accessToken))
                .put("reviewer_note", note)
        )
    }

    private fun patchJson(accessToken: String, pathAndQuery: String, payload: JSONObject) {
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/$pathAndQuery")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Content-Type", "application/json")
            .addHeader("Prefer", "return=minimal")
            .patch(payload.toString().toRequestBody(jsonMediaType))
            .build()
        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException("Gagal memperbarui Premium: $body")
        }
    }

    fun submitDeviceResetRequest(
        accessToken: String,
        username: String,
        packageCode: String,
        deviceId: String
    ) {
        val payload = JSONObject()
            .put("username", username.uppercase(Locale.US))
            .put("package_code", packageCode.uppercase(Locale.US).takeIf { it in listOf("P1", "P2", "P3") } ?: "P1")
            .put("amount", 0)
            .put("proof_path", "-")
            .put("request_type", "device_reset")
            .put("requested_device_id", deviceId)
            .toString()

        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/monitoring_premium_requests")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Content-Type", "application/json")
            .addHeader("Prefer", "return=minimal")
            .post(payload.toRequestBody(jsonMediaType))
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException("Gagal mengirim permintaan verifikasi device: $body")
        }
    }

    private fun fetchPrintRemainingCustomers(accessToken: String, onPage: (Int) -> Unit): List<CustomerDebt> {
        val allRows = mutableListOf<CustomerDebt>()
        var offset = 0
        while (true) {
            val page = fetchPrintRemainingCustomersPage(accessToken, offset)
            allRows.addAll(page)
            onPage(allRows.size)
            if (page.size < pageSize) break
            offset += pageSize
        }
        return allRows
    }

    private fun fetchPrintRemainingCustomersPage(accessToken: String, offset: Int): List<CustomerDebt> {
        val end = offset + pageSize - 1
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/rpc/monitoring_print_remaining_customers")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Content-Type", "application/json")
            .addHeader("Accept", "application/json")
            .addHeader("Range-Unit", "items")
            .addHeader("Range", "$offset-$end")
            .post("{}".toRequestBody(jsonMediaType))
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (response.code == 401) throw SessionExpiredException()
            if (!response.isSuccessful) throw IOException("Gagal mengambil data cetak semua petugas.")
            val array = JSONArray(body)
            return List(array.length()) { index -> array.getJSONObject(index).toCustomerDebt() }
        }
    }

    private fun fetchPrintCustomerByIdpel(accessToken: String, idpel: String): CustomerDebt? {
        val payload = JSONObject().put("p_idpel", idpel).toString()
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/rpc/monitoring_print_customer_by_idpel")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Content-Type", "application/json")
            .addHeader("Accept", "application/json")
            .post(payload.toRequestBody(jsonMediaType))
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException("Gagal mencari IDPEL untuk cetak.")
            val array = JSONArray(body)
            if (array.length() == 0) return null
            return array.getJSONObject(0).toCustomerDebt()
        }
    }

    private fun fetchRemainingCustomersPage(accessToken: String, offset: Int, petugas: String?): List<CustomerDebt> {
        val end = offset + pageSize - 1
        val petugasFilter = petugas?.let { "&petugas=eq.${encodeQueryValue(it)}" }.orEmpty()
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/monitoring_remaining_customers?select=petugas,idpel,nama,tarif,daya,alamat,lembar,kolok,koked,rptag,uploaded_at&report_id=eq.main$petugasFilter&order=kolok.asc,koked.asc")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Accept", "application/json")
            .addHeader("Range-Unit", "items")
            .addHeader("Range", "$offset-$end")
            .get()
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (response.code == 401) throw SessionExpiredException()
            if (!response.isSuccessful) {
                throw IOException(appUpdateMessage(body, "Gagal mengambil data tunggakan."))
            }

            val array = JSONArray(body)
            return List(array.length()) { index ->
                array.getJSONObject(index).toCustomerDebt()
            }
        }
    }

    private fun fetchLatestDebtUploadAtForPetugas(accessToken: String, petugas: String?): String? {
        val petugasFilter = petugas?.let { "&petugas=eq.${encodeQueryValue(it)}" }.orEmpty()
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/monitoring_remaining_customers?select=uploaded_at&report_id=eq.main$petugasFilter&order=uploaded_at.desc&limit=1")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Accept", "application/json")
            .get()
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (response.code == 401) throw SessionExpiredException()
            if (!response.isSuccessful) throw IOException(appUpdateMessage(body, "Gagal mengecek update data tunggakan."))
            val array = JSONArray(body)
            if (array.length() == 0) return null
            return array.getJSONObject(0).optString("uploaded_at").ifBlank { null }
        }
    }

    private fun fetchDebtUpdateSignal(accessToken: String): String? {
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/monitoring_app_state?select=updated_at,payload&id=eq.debt-update-signal&limit=1")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Accept", "application/json")
            .get()
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (response.code == 401) throw SessionExpiredException()
            if (!response.isSuccessful) return null
            val array = JSONArray(body)
            if (array.length() == 0) return null

            val item = array.getJSONObject(0)
            val payloadValue = item.opt("payload")
            val payload = when (payloadValue) {
                is JSONObject -> payloadValue
                is String -> runCatching { JSONObject(payloadValue) }.getOrNull()
                else -> null
            }
            val snapshotVersion = payload
                ?.optJSONObject("offlineSnapshot")
                ?.optString("version")
                .orEmpty()
            val uploadedAt = payload?.optString("uploadedAt").orEmpty()
            return snapshotVersion.ifBlank {
                uploadedAt.ifBlank { item.optString("updated_at").ifBlank { null } }
            }
        }
    }

    private fun fetchReceiptMetersPage(accessToken: String, offset: Int): List<ReceiptMeter> {
        val end = offset + pageSize - 1
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/monitoring_receipt_meters?select=idpel,stand_awal,stand_akhir&report_id=eq.main&order=idpel.asc")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Accept", "application/json")
            .addHeader("Range-Unit", "items")
            .addHeader("Range", "$offset-$end")
            .get()
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (!response.isSuccessful) throw IOException(appUpdateMessage(body, "Gagal mengambil data stand meter."))
            val array = JSONArray(body)
            return List(array.length()) { index ->
                val item = array.getJSONObject(index)
                ReceiptMeter(
                    idpel = item.optString("idpel"),
                    standAwal = item.optString("stand_awal"),
                    standAkhir = item.optString("stand_akhir")
                )
            }
        }
    }

    private fun fetchOfflineSyncPage(accessToken: String, offset: Int): List<OfflineSyncItem> {
        val payload = JSONObject()
            .put("p_offset", offset)
            .put("p_limit", pageSize)
            .toString()
        val request = Request.Builder()
            .url("${BuildConfig.SUPABASE_URL}/rest/v1/rpc/monitoring_sync_offline_page")
            .addHeader("apikey", BuildConfig.SUPABASE_ANON_KEY)
            .addHeader("Authorization", "Bearer $accessToken")
            .addHeader("x-simontok-version", appVersionHeader)
            .addHeader("Content-Type", "application/json")
            .addHeader("Accept", "application/json")
            .post(payload.toRequestBody(jsonMediaType))
            .build()

        client.newCall(request).execute().use { response ->
            val body = response.body?.string().orEmpty()
            if (response.code == 401) throw SessionExpiredException()
            if (!response.isSuccessful) {
                throw IOException(appUpdateMessage(body, "Gagal mengambil paket data offline."))
            }
            val array = JSONArray(body)
            return List(array.length()) { index ->
                val item = array.getJSONObject(index)
                val idpel = item.optString("idpel")
                val meter = ReceiptMeter(
                    idpel = idpel,
                    standAwal = item.optString("stand_awal"),
                    standAkhir = item.optString("stand_akhir")
                )
                OfflineSyncItem(
                    row = item.toCustomerDebt(),
                    meter = meter
                )
            }
        }
    }

    private fun <T> post(callback: (Result<T>) -> Unit, result: Result<T>) {
        mainHandler.post { callback(result) }
    }
}

internal fun reconnectDelayMs(failures: Int): Long =
    (5_000L shl failures.coerceIn(0, 4)).coerceAtMost(60_000L)

class RealtimeDebtSignalSubscription(
    private val client: OkHttpClient,
    private val accessToken: String,
    private val onUpdate: (String) -> Unit,
    private val onStatus: (String) -> Unit = {}
) {
    @Volatile
    private var active = false
    @Volatile
    private var webSocket: WebSocket? = null
    @Volatile
    private var reconnectFailures = 0
    private var ref = 1

    fun start() {
        if (active) return
        active = true
        connect()
    }

    @Synchronized
    fun stop() {
        active = false
        webSocket?.close(1000, "closed")
        webSocket = null
    }

    @Synchronized
    private fun connect() {
        if (!active) return
        val realtimeUrl = BuildConfig.SUPABASE_URL
            .replace("https://", "wss://")
            .replace("http://", "ws://")
            .trimEnd('/') + "/realtime/v1/websocket?apikey=${BuildConfig.SUPABASE_ANON_KEY}&vsn=1.0.0"
        val request = Request.Builder()
            .url(realtimeUrl)
            .addHeader("Authorization", "Bearer $accessToken")
            .build()

        webSocket = client.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                onStatus("Realtime aktif.")
                joinChannel(webSocket)
                startHeartbeat(webSocket)
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                if (!active || this@RealtimeDebtSignalSubscription.webSocket !== webSocket) return
                reconnectFailures = 0
                handleRealtimeMessage(text)
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                onStatus("Realtime terputus, mencoba sambung ulang.")
                reconnectLater(webSocket)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                reconnectLater(webSocket)
            }
        })
    }

    private fun joinChannel(webSocket: WebSocket) {
        val payload = JSONObject()
            .put(
                "config",
                JSONObject()
                    .put("broadcast", JSONObject().put("self", false))
                    .put("presence", JSONObject())
                    .put("postgres_changes", JSONArray())
            )
            .put("access_token", accessToken)
        webSocket.send(
            JSONObject()
                .put("topic", "realtime:debt-update-signal")
                .put("event", "phx_join")
                .put("payload", payload)
                .put("ref", nextRef())
                .toString()
        )
    }

    private fun startHeartbeat(webSocket: WebSocket) {
        thread {
            while (active && this.webSocket === webSocket) {
                Thread.sleep(25_000)
                if (!active || this.webSocket !== webSocket) break
                webSocket.send(
                    JSONObject()
                        .put("topic", "phoenix")
                        .put("event", "heartbeat")
                        .put("payload", JSONObject())
                        .put("ref", nextRef())
                        .toString()
                )
            }
        }
    }

    @Synchronized
    private fun reconnectLater(disconnected: WebSocket) {
        if (!active || webSocket !== disconnected) return
        webSocket = null
        val delay = reconnectDelayMs(reconnectFailures++)
        thread {
            Thread.sleep(delay)
            if (active) connect()
        }
    }

    private fun handleRealtimeMessage(text: String) {
        val json = runCatching { JSONObject(text) }.getOrNull() ?: return
        if (json.optString("event") != "broadcast") return
        val envelope = json.optJSONObject("payload") ?: return
        if (envelope.optString("event") != "debt-update") return
        val payload = envelope.optJSONObject("payload")
        val snapshotVersion = payload
            ?.optJSONObject("offlineSnapshot")
            ?.optString("version")
            .orEmpty()
        val uploadedAt = payload?.optString("uploadedAt").orEmpty()
        onUpdate(snapshotVersion.ifBlank { uploadedAt })
    }

    @Synchronized
    private fun nextRef(): String {
        return (ref++).toString()
    }
}

data class AppRelease(
    val latestVersion: String = BuildConfig.VERSION_NAME,
    val minimumVersion: String = BuildConfig.VERSION_NAME,
    val downloadUrl: String = "",
    val message: String = "",
    val forceUpdate: Boolean = false
)

private fun appUpdateMessage(body: String, fallback: String): String {
    return if (body.contains("monitoring_app_version_ok", ignoreCase = true) ||
        body.contains("row-level security", ignoreCase = true) ||
        body.contains("permission denied", ignoreCase = true)
    ) {
        "Silakan update aplikasi ke versi terbaru."
    } else {
        fallback
    }
}

internal fun usernameToPetugasCandidates(username: String): List<String> {
    val code = username.substringAfter('.', username).trim().uppercase(Locale.US)
    val primary = mapOf(
        "ADRI" to listOf("ADRI"),
        "ANANG" to listOf("ANANG RIDWAN"),
        "CECEP" to listOf("CECEP HIDAYAT"),
        "DEDI" to listOf("DEDI YANTO"),
        "ROBY" to listOf("M. ROBY MASHRUR"),
        "TOHIR" to listOf("MUHAMMAD TOHIR"),
        "SUWARDI" to listOf("SUWARDI"),
        "TRI" to listOf("TRI RIBOWO"),
        "AMRIZAL" to listOf("AMRIZAL"),
        "ARBAIN" to listOf("ARBAIN"),
        "BUN" to listOf("BUNJAMIN"),
        "DWI" to listOf("DWI WIBOWO", "DWI WIBBOWO", "DWI WIBWOWO"),
        "EKO" to listOf("EKO DARWANTO"),
        "HASIM" to listOf("HASIM"),
        "RAHUL" to listOf("RAHUL FARISTA R", "RAHUL FARISTA R.", "RAHUL FARISTA"),
        "NICO" to listOf("NICO DIAN HADINATA"),
        "ILVAN" to listOf("ILVAN HALMAHERA")
    )[code].orEmpty()

    return (primary + code).distinct()
}

fun isSuperUser(username: String): Boolean {
    return username.trim().equals("14390.NONET", ignoreCase = true)
}

private fun encodeQueryValue(value: String): String {
    return URLEncoder.encode(value, Charsets.UTF_8.name()).replace("+", "%20")
}

data class UserSession(
    val username: String,
    val accessToken: String,
    val refreshToken: String = ""
)

data class CustomerDebt(
    val petugas: String,
    val idpel: String,
    val nama: String,
    val tarif: String,
    val daya: String,
    val alamat: String,
    val lembar: Int,
    val kolok: String,
    val koked: String,
    val rptag: Double,
    val uploadedAt: String = ""
)

data class OfflineSyncData(
    val rows: List<CustomerDebt>,
    val meters: Map<String, ReceiptMeter>,
    val dataVersion: String? = null,
    val notModified: Boolean = false
)

private data class OfflineSnapshotManifest(
    val version: String,
    val ownPath: String,
    val ownSha256: String,
    val ownCount: Int,
    val allPath: String,
    val allSha256: String,
    val allCount: Int
)

private data class OfflineSyncItem(
    val row: CustomerDebt,
    val meter: ReceiptMeter?
)

data class PremiumStatus(
    val packageCode: String = "FREE",
    val activeUntil: String? = null,
    val deviceBound: Boolean = false,
    val boundToOtherDevice: Boolean = false,
    val activeFrom: String? = null
) {
    fun hasActivePeriod(today: String = premiumTodayWib()): Boolean {
        val until = activeUntil ?: return false
        if (!isPremiumDate(until) || !isPremiumDate(today)) return false
        if (activeFrom != null && (!isPremiumDate(activeFrom) || activeFrom > today)) return false
        return packageCode in setOf("P1", "P2", "P3", "SIMONTOK_PREMIUM", "BILLMAN_PRO") && until >= today
    }
    fun isActive(today: String = premiumTodayWib()): Boolean = hasActivePeriod(today) && deviceBound && !boundToOtherDevice
}

data class PremiumAdminRequest(
    val id: String,
    val userId: String,
    val username: String,
    val packageCode: String,
    val amount: Int,
    val proofPath: String,
    val createdAt: String,
    val requestType: String,
    val requestedDeviceId: String
)

fun premiumPackageAmount(packageCode: String): Int {
    return when (packageCode.uppercase(Locale.US)) {
        "P1" -> 15000
        "P2" -> 25000
        "P3" -> 50000
        "SIMONTOK_PREMIUM", "BILLMAN_PRO" -> 50000
        else -> 0
    }
}

fun formatRupiah(value: Double): String {
    return NumberFormat.getCurrencyInstance(Locale("id", "ID")).format(value).replace(",00", "")
}

fun normalizeIdpel(value: String): String {
    return value.filter(Char::isDigit)
}
