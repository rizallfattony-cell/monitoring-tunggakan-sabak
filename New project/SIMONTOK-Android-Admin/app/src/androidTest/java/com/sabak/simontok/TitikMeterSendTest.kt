package com.sabak.simontok

import android.graphics.Bitmap
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import java.io.File
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

class TitikMeterSendTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    @Test fun failedSendKeepsDraftAndOffersRetry() {
        val context = compose.activity
        val owner = "TEST"
        val database = "send-${UUID.randomUUID()}.db"
        val photo = File.createTempFile("house", ".jpg", context.cacheDir)
        photo.outputStream().use {
            Bitmap.createBitmap(80, 80, Bitmap.Config.ARGB_8888).compress(Bitmap.CompressFormat.JPEG, 90, it)
        }
        val store = TitikMeterStore(context, database)
        val gate = CountDownLatch(1)
        try {
            val order = TitikMeterWorkOrder(
                "wo", "test", "A", "Test", "WO-001", "123", "001234567890", "Pelanggan uji", "Sabak", "assigned", "", ""
            )
            val draft = TitikMeterCapture(
                "capture", order.id, owner, "", photo.absolutePath, -1.2, 103.8, 6.5f,
                "2026-12-13T05:42:00Z", "2026-12-13T05:42:00Z", 0, true, false, false, "", ""
            )
            val other = order.copy(id = "empty", workOrderNumber = "WO-002", idpel = "001234567891")
            store.replaceWorkOrders(owner, listOf(order, other))
            store.saveCapture(owner, draft)
            val api = SupabaseApi()
            var initialRefresh = true
            compose.setContent {
                TitikMeterModuleDialog(
                    username = owner, api = api, store = store,
                    freshSession = {
                        if (initialRefresh) {
                            initialRefresh = false
                            error("Uji offline")
                        }
                        gate.await(15, TimeUnit.SECONDS)
                        error("Otorisasi Google gagal.")
                    },
                    onSummaryChanged = {}, onDismiss = {}
                )
            }
            fun waitFor(text: String) = compose.waitUntil(10_000) {
                compose.onAllNodesWithText(text).fetchSemanticsNodes().isNotEmpty()
            }
            waitFor("Uji offline")
            compose.onNodeWithText("IDPEL 001234567890").assertIsDisplayed()
            compose.onNodeWithText("IDPEL 001234567891").assertIsDisplayed().performClick()
            compose.onNodeWithText("Kirim").assertIsNotEnabled()
            compose.onNodeWithContentDescription("Kembali").performClick()
            compose.onNodeWithText("IDPEL 001234567890").performClick()
            compose.onNodeWithText("Kirim").assertIsDisplayed().assertIsEnabled().performClick()
            compose.onNodeWithText("Mengirim...").assertIsNotEnabled()
            gate.countDown()
            waitFor("Kirim ulang")
            compose.onNodeWithText("Kirim ulang").assertIsDisplayed().assertIsEnabled()
            compose.onNodeWithText("Belum terkirim. Otorisasi Google gagal.").assertIsDisplayed()
            compose.onNodeWithText("GPS dan foto rumah siap dikirim.").assertDoesNotExist()
            assertEquals(draft.copy(lastError = "Otorisasi Google gagal."), store.pendingCaptures(owner).single())
        } finally {
            gate.countDown()
            store.close()
            context.deleteDatabase(database)
            photo.delete()
        }
    }
}
