package com.sabak.simontok

import android.content.Context
import java.io.File

internal data class TitikMeterSyncResult(
    val workOrders: List<TitikMeterWorkOrder>,
    val captures: Map<String, TitikMeterCapture>,
    val summary: TitikMeterSummary,
    val message: String,
    val online: Boolean
)

internal object TitikMeterSync {
    fun run(
        context: Context,
        username: String,
        accessToken: String,
        api: SupabaseApi
    ): TitikMeterSyncResult {
        TitikMeterStore(context).use { store ->
            var sent = 0
            var failed = 0
            val localOrders = store.activeWorkOrders(username).associateBy { it.id }
            store.pendingCaptures(username).forEach { capture ->
                val workOrder = localOrders[capture.workOrderId] ?: return@forEach
                if (
                    capture.latitude == null || capture.longitude == null || capture.accuracy == null ||
                    !capture.precise || capture.mock || capture.lockedAt.isBlank() ||
                    capture.photoPath.isBlank() || capture.housePhotoPath.isBlank()
                ) return@forEach
                val result = runCatching {
                    val meterPhoto = File(capture.photoPath)
                    val housePhoto = File(capture.housePhotoPath)
                    require(meterPhoto.isFile && meterPhoto.length() > 0) { "Foto meter tidak ditemukan di perangkat." }
                    require(housePhoto.isFile && housePhoto.length() > 0) { "Foto bangunan tidak ditemukan di perangkat." }
                    api.uploadTitikMeterPhoto(accessToken, capture, workOrder, "meter", meterPhoto.readBytes())
                    api.uploadTitikMeterPhoto(accessToken, capture, workOrder, "house", housePhoto.readBytes())
                    api.submitTitikMeterCapture(accessToken, capture, workOrder)
                }
                result.onSuccess {
                    store.markSynced(username, capture.id, "google-drive")
                    sent += 1
                }.onFailure { error ->
                    store.markError(username, capture.id, error.message ?: "Sinkronisasi gagal.")
                    failed += 1
                }
            }

            val remote = runCatching { api.fetchTitikMeterWorkOrders(accessToken) }
            remote.onSuccess { rows ->
                store.replaceWorkOrders(username, rows)
                store.markSyncCompleted(username)
            }
            val workOrders = store.activeWorkOrders(username)
            val captures = store.capturesByWorkOrder(username)
            val summary = store.summary(username)
            val message = when {
                remote.isFailure && workOrders.isNotEmpty() -> "Offline. Menampilkan WO yang tersimpan di perangkat."
                remote.isFailure -> "Belum dapat mengambil WO. Periksa koneksi atau akses project."
                failed > 0 -> "$sent hasil terkirim, $failed masih menunggu sinkronisasi."
                sent > 0 -> "$sent hasil Titik Meter berhasil disinkronkan."
                summary.activeCount == 0 -> "Belum ada WO aktif untuk akun ini."
                else -> "WO dan status sinkronisasi sudah diperbarui."
            }
            return TitikMeterSyncResult(workOrders, captures, summary, message, remote.isSuccess)
        }
    }

}
