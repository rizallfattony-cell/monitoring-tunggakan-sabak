package com.sabak.simontok

import java.io.IOException
import org.junit.Assert.*
import org.junit.Test

class SupabaseUsageTest {
    private fun unexpected(): Nothing = error("Unexpected fallback")

    @Test fun cloudflareVersionAndPushTimestampReferToSamePublication() {
        val id = "2026-12-17T09-15-00.12-00-00-012345abcdef"
        val source = "2026-12-17T09:15:00.12+00:00"
        val push = "2026-12-17T09:15:00.120Z"
        assertTrue(snapshotMatchesUpload(id, source))
        assertTrue(snapshotMatchesUpload(id, push))
        assertTrue(manifestMatches(id, source, push))
        assertTrue(manifestMatches(id, source, id))
        assertFalse(manifestMatches(id, source, id.dropLast(1) + "1"))
        assertFalse(manifestMatches(id, source, "2026-12-17T09:15:00.121Z"))
        assertFalse(manifestMatches(id, "", push))
        assertFalse(snapshotMatchesUpload(id, id.dropLast(1) + "1"))
        assertEquals(id, latestDebtVersion("14390.DWI", { id }, { source }, ::unexpected, ::unexpected))
        val newer = "2026-12-17T09:15:02+00:00"
        assertEquals(newer, latestDebtVersion("14390.DWI", { id }, { newer }, ::unexpected, ::unexpected))
    }

    @Test fun reconnectBackoffIsBounded() {
        assertEquals(listOf(5000L, 10000L, 20000L, 40000L, 60000L, 60000L),
            (0..5).map(::reconnectDelayMs))
    }

    @Test fun normalCheckUsesTwoRequestsRegardlessOfAliases() {
        for (username in listOf("14390.ADRI", "14390.DWI", "14390.RAHUL", "14390.NONET")) {
            val calls = mutableListOf<String>()
            val version = latestDebtVersion(username,
                signal = { calls.add("signal"); "2026-12-15" },
                latest = { calls.add(it ?: "visible"); "2026-12-16" },
                readableRows = ::unexpected, fingerprint = ::unexpected)
            assertEquals(listOf("signal", "visible"), calls)
            assertEquals("2026-12-16", version)
        }
    }

    @Test fun newerPublishedSignalWinsAndAliasesRemainAFallback() {
        assertEquals("2026-12-17", latestDebtVersion("14390.DWI", { "2026-12-17" },
            { "2026-12-16" }, ::unexpected, ::unexpected))
        assertEquals("2026-12-16", latestDebtVersion("14390.DWI", { null },
            { name -> when (name) {
                null -> throw IOException("Not available")
                "DWI WIBBOWO" -> "2026-12-16"
                else -> "2026-12-14"
            } }, ::unexpected, ::unexpected))
        assertEquals("rows:2", latestDebtVersion("14390.NONET", { null },
            { name -> assertNull(name); null }, { null }, { "rows:2" }))
    }

    @Test fun healthyOrOfflineSessionDoesNotRotate() {
        assertEquals("existing", withSessionRetry("existing", ::unexpected) { it })
        val error = runCatching {
            withSessionRetry<Unit>("existing", ::unexpected) { throw IOException("offline") }
        }.exceptionOrNull()
        assertEquals("offline", error?.message)
    }

    @Test fun expiredSessionRetriesOnlyOnceBeforeAnyAliasFallback() {
        var rotations = 0
        val attempts = mutableListOf<String>()
        val refresh = { rotations++; UserSession("14390.DWI", "renewed") }
        val result = withSessionRetry("expired", refresh) { token ->
            attempts.add(token)
            latestDebtVersion("14390.DWI",
                { if (token == "expired") throw SessionExpiredException() else "new" },
                { null }, ::unexpected, ::unexpected)
        }
        assertEquals("new", result)
        assertEquals(listOf("expired", "renewed"), attempts)
        assertEquals(1, rotations)
        val failed = runCatching {
            withSessionRetry<Unit>("expired", refresh) { throw SessionExpiredException() }
        }
        assertTrue(failed.exceptionOrNull() is SessionExpiredException)
        assertEquals(2, rotations)
    }
}
