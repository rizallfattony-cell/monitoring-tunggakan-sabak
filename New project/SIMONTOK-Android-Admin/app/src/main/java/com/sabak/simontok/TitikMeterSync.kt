package com.sabak.simontok

import java.io.File
import java.net.SocketException
import java.net.SocketTimeoutException
import java.net.UnknownHostException

internal fun TitikMeterCapture.hasValidGps() =
    precise && !mock && lockedAt.isNotBlank() && capturedAt.isNotBlank() && ageMs in 0..30_000 &&
        latitude != null && latitude in -90.0..90.0 && longitude != null && longitude in -180.0..180.0 &&
        accuracy != null && accuracy > 0f && accuracy < 10f

internal sealed interface TitikMeterSyncAction {
    data object Refresh : TitikMeterSyncAction
    data object SendAll : TitikMeterSyncAction
    data class Send(val workOrderId: String) : TitikMeterSyncAction

    fun accepts(capture: TitikMeterCapture): Boolean =
        this != Refresh && (this !is Send || workOrderId == capture.workOrderId) &&
            !capture.synced && capture.hasValidGps() && capture.housePhotoPath.isNotBlank()
}

internal fun Throwable.titikMeterSendError(): String = when (this) {
    is UnknownHostException, is SocketException, is SocketTimeoutException ->
        "Koneksi terputus. Periksa internet lalu coba lagi."
    else -> message?.takeIf { it.isNotBlank() } ?: "Pengiriman belum dikonfirmasi. Coba lagi."
}

internal object TitikMeterSync {
    fun run(
        store: TitikMeterStore,
        username: String,
        accessToken: String,
        api: SupabaseApi,
        action: TitikMeterSyncAction
    ): String {
        var sent = 0
        var failed = 0
        if (action != TitikMeterSyncAction.Refresh) {
            val localOrders = store.activeWorkOrders(username).associateBy { it.id }
            val pending = store.pendingCaptures(username).filter(action::accepts)
            if (action is TitikMeterSyncAction.Send) {
                check(pending.size == 1 && action.workOrderId in localOrders) {
                    "WO belum siap dikirim. Periksa GPS dan foto rumah."
                }
            }
            pending.forEach { capture ->
                val workOrder = localOrders[capture.workOrderId] ?: return@forEach
                val result = runCatching {
                    val housePhoto = File(capture.housePhotoPath)
                    require(housePhoto.isFile && housePhoto.length() > 0) { "Foto rumah tidak ditemukan di perangkat." }
                    api.uploadTitikMeterPhoto(accessToken, capture, workOrder, "house", housePhoto.readBytes())
                    api.submitTitikMeterCapture(accessToken, capture, workOrder)
                    store.markSynced(username, capture.id, "google-drive")
                }
                if (action is TitikMeterSyncAction.Send) {
                    result.getOrThrow()
                    return "${workOrder.workOrderNumber} berhasil dikirim."
                }
                result.onSuccess { sent++ }.onFailure { error ->
                    store.markError(username, capture.id, error.titikMeterSendError())
                    failed++
                }
            }
        }

        val remote = runCatching { api.fetchTitikMeterWorkOrders(accessToken) }
        remote.onSuccess { rows ->
            store.replaceWorkOrders(username, rows)
            store.markSyncCompleted(username)
        }
        val summary = store.summary(username)
        return when {
            failed > 0 -> "$sent WO terkirim, $failed belum terkirim. Buka detail untuk mencoba lagi."
            sent > 0 -> "$sent WO berhasil dikirim."
            remote.isFailure && summary.activeCount > 0 -> "Offline. Menampilkan WO yang tersimpan di perangkat."
            remote.isFailure -> "Belum dapat mengambil WO. Periksa koneksi atau akses project."
            summary.activeCount == 0 -> "Belum ada WO aktif untuk akun ini."
            else -> "Daftar WO sudah diperbarui."
        }
    }
}
