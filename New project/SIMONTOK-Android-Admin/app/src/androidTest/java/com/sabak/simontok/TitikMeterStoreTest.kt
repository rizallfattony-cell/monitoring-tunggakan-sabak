package com.sabak.simontok

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Before
import org.junit.Test
import java.io.File
import java.util.UUID

class TitikMeterStoreTest {
    private lateinit var context: Context
    private lateinit var store: TitikMeterStore
    private lateinit var databaseName: String

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        databaseName = "titik_meter_test_${UUID.randomUUID()}.db"
        store = TitikMeterStore(context, databaseName)
    }

    @After
    fun tearDown() {
        store.close()
        context.deleteDatabase(databaseName)
    }

    @Test
    fun pendingCaptureRemainsOfflineUntilLocationAndSyncAreRecorded() {
        val owner = "14390.PETUGAS"
        val otherOwner = "14390.LAIN"
        val workOrder = TitikMeterWorkOrder(
            id = UUID.randomUUID().toString(),
            projectId = UUID.randomUUID().toString(),
            projectCode = "TM-01",
            projectName = "Titik Meter",
            workOrderNumber = "WO-001",
            meterNumber = "123456",
            idpel = "143900000001",
            customerName = "PELANGGAN UJI",
            address = "SABAK",
            status = "assigned",
            scheduledDate = "2026-12-08",
            updatedAt = "2026-12-08T08:00:00Z"
        )
        store.replaceWorkOrders(owner, listOf(workOrder))

        val photo = File(context.cacheDir, "${UUID.randomUUID()}.jpg").apply { writeBytes(byteArrayOf(1, 2, 3)) }
        val capture = TitikMeterCapture(
            id = UUID.randomUUID().toString(),
            workOrderId = workOrder.id,
            owner = owner,
            photoPath = "",
            housePhotoPath = photo.absolutePath,
            latitude = null,
            longitude = null,
            accuracy = null,
            capturedAt = "2026-12-08T08:05:00Z",
            lockedAt = "",
            ageMs = 0,
            precise = false,
            mock = false,
            synced = false,
            remotePhotoPath = "",
            lastError = ""
        )
        store.saveCapture(owner, capture)

        assertEquals(TitikMeterSummary(activeCount = 1, pendingCount = 1), store.summary(owner).copy(lastSyncAt = ""))
        assertEquals(TitikMeterSummary(), store.summary(otherOwner))

        store.updateLocation(
            owner, capture.id, -1.274, 103.835, 7.5f,
            "2026-12-08T08:05:00Z", "2026-12-08T08:05:00Z", 0, false
        )
        val located = store.pendingCaptures(owner).single()
        assertNotNull(located.latitude)
        assertNotNull(located.longitude)

        val second = workOrder.copy(id = "second", workOrderNumber = "WO-002")
        store.replaceWorkOrders(owner, listOf(workOrder, second))
        store.saveCapture(owner, located.copy(id = "second-capture", workOrderId = second.id))
        store.markError(owner, capture.id, "Otorisasi Google gagal.")
        store.replaceWorkOrders(owner, emptyList())
        val retry = store.capturesByWorkOrder(owner).getValue(workOrder.id)
        assertEquals(located.copy(lastError = "Otorisasi Google gagal."), retry)
        assertEquals(true, File(retry.housePhotoPath).isFile)

        store.markSynced(owner, capture.id, "${owner}/${workOrder.id}/${capture.id}.jpg")
        assertEquals(listOf(second), store.activeWorkOrders(owner))
        assertEquals(1, store.summary(owner).pendingCount)
        assertEquals("second-capture", store.pendingCaptures(owner).single().id)
        assertEquals("", store.pendingCaptures(owner).single().lastError)
        photo.delete()
    }

    @Test
    fun workOrdersAreSortedByKolokThenSortNumber() {
        val owner = "14390.PETUGAS"
        store.replaceWorkOrders(owner, listOf(
            workOrder(id = "c-2", kolok = "C", sortNo = 2),
            workOrder(id = "a-5", kolok = "A", sortNo = 5),
            workOrder(id = "a-2", kolok = "A", sortNo = 2),
            workOrder(id = "a-empty", kolok = "A", sortNo = 0)
        ))

        assertEquals(
            listOf("a-2", "a-5", "a-empty", "c-2"),
            store.activeWorkOrders(owner).map(TitikMeterWorkOrder::id)
        )
    }

    private fun workOrder(id: String, kolok: String, sortNo: Int) = TitikMeterWorkOrder(
        id = id,
        projectId = "titik-meter",
        projectCode = kolok,
        projectName = "Titik Meter",
        workOrderNumber = "WO-$id",
        meterNumber = id,
        idpel = id,
        customerName = "Pelanggan $id",
        address = "Alamat $id",
        status = "assigned",
        scheduledDate = "",
        updatedAt = "2026-12-08T08:00:00Z",
        sortNo = sortNo
    )
}
