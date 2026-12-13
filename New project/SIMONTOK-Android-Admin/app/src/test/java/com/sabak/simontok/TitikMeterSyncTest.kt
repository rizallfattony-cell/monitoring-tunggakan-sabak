package com.sabak.simontok

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TitikMeterSyncTest {
    private val capture = TitikMeterCapture(
        id = "one", workOrderId = "wo-1", owner = "test", photoPath = "", housePhotoPath = "house.jpg",
        latitude = -1.2, longitude = 103.8, accuracy = 6.5f, capturedAt = "2026-12-13T05:42:00Z",
        lockedAt = "2026-12-13T05:42:00Z", ageMs = 0, precise = true, mock = false,
        synced = false, remotePhotoPath = "", lastError = ""
    )
    private val send = TitikMeterSyncAction.Send(capture.workOrderId)

    @Test fun sendOnlySelectsThisWorkOrderAndAllowsRetry() {
        val retry = capture.copy(lastError = "Otorisasi Google gagal.")
        val other = capture.copy(id = "two", workOrderId = "wo-2")
        val drafts = listOf(other, retry, capture.copy(synced = true))
        assertEquals(listOf(retry), drafts.filter(send::accepts))
        assertEquals(listOf(other, retry), drafts.filter(TitikMeterSyncAction.SendAll::accepts))
        assertTrue(drafts.none(TitikMeterSyncAction.Refresh::accepts))
    }

    @Test fun requiresValidGpsAndHousePhotoOnly() {
        assertTrue(send.accepts(capture))
        listOf(
            capture.copy(housePhotoPath = "", photoPath = "meter.jpg"),
            capture.copy(accuracy = null), capture.copy(accuracy = 10f), capture.copy(accuracy = 0f),
            capture.copy(latitude = null), capture.copy(longitude = 200.0),
            capture.copy(precise = false), capture.copy(mock = true),
            capture.copy(lockedAt = ""), capture.copy(ageMs = 30_001)
        ).forEach { assertFalse(send.accepts(it)) }
    }
}
