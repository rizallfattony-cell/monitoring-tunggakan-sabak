package com.sabak.simontok

import android.content.ContentValues
import android.content.Context
import android.database.Cursor
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import java.io.File
import java.util.Locale

internal data class TitikMeterWorkOrder(
    val id: String,
    val projectId: String,
    val projectCode: String,
    val projectName: String,
    val workOrderNumber: String,
    val meterNumber: String,
    val idpel: String,
    val customerName: String,
    val address: String,
    val status: String,
    val scheduledDate: String,
    val updatedAt: String,
    val version: Int = 1,
    val sortNo: Int = 0,
    val reason: String = ""
)

internal data class TitikMeterCapture(
    val id: String,
    val workOrderId: String,
    val owner: String,
    val photoPath: String,
    val housePhotoPath: String,
    val latitude: Double?,
    val longitude: Double?,
    val accuracy: Float?,
    val capturedAt: String,
    val lockedAt: String,
    val ageMs: Int,
    val precise: Boolean,
    val mock: Boolean,
    val synced: Boolean,
    val remotePhotoPath: String,
    val lastError: String
)

internal data class TitikMeterSummary(
    val activeCount: Int = 0,
    val pendingCount: Int = 0,
    val lastSyncAt: String = ""
)

internal class TitikMeterStore(
    context: Context,
    databaseName: String = "titik_meter.db"
) : SQLiteOpenHelper(
    context.applicationContext,
    databaseName,
    null,
    2
) {
    private val appContext = context.applicationContext

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """CREATE TABLE work_orders (
                owner TEXT NOT NULL,
                id TEXT NOT NULL,
                project_id TEXT NOT NULL,
                project_code TEXT NOT NULL,
                project_name TEXT NOT NULL,
                work_order_number TEXT NOT NULL,
                meter_number TEXT NOT NULL,
                idpel TEXT NOT NULL,
                customer_name TEXT NOT NULL,
                address TEXT NOT NULL,
                status TEXT NOT NULL,
                scheduled_date TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                version INTEGER NOT NULL DEFAULT 1,
                sort_no INTEGER NOT NULL DEFAULT 0,
                reason TEXT NOT NULL DEFAULT '',
                PRIMARY KEY(owner,id)
            )""".trimIndent()
        )
        db.execSQL("CREATE INDEX work_orders_owner_status ON work_orders(owner,status,scheduled_date,id)")
        db.execSQL(
            """CREATE TABLE captures (
                id TEXT PRIMARY KEY,
                owner TEXT NOT NULL,
                work_order_id TEXT NOT NULL,
                photo_path TEXT NOT NULL,
                house_photo_path TEXT NOT NULL DEFAULT '',
                latitude REAL,
                longitude REAL,
                accuracy REAL,
                captured_at TEXT NOT NULL,
                locked_at TEXT NOT NULL DEFAULT '',
                age_ms INTEGER NOT NULL DEFAULT 0,
                precise INTEGER NOT NULL DEFAULT 0,
                mock INTEGER NOT NULL DEFAULT 0,
                synced INTEGER NOT NULL DEFAULT 0,
                remote_photo_path TEXT NOT NULL DEFAULT '',
                last_error TEXT NOT NULL DEFAULT ''
            )""".trimIndent()
        )
        db.execSQL("CREATE INDEX captures_owner_pending ON captures(owner,synced,captured_at)")
        db.execSQL("CREATE INDEX captures_work_order ON captures(owner,work_order_id,captured_at DESC)")
        db.execSQL("CREATE TABLE sync_meta (owner TEXT PRIMARY KEY,last_sync_at TEXT NOT NULL)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            db.execSQL("ALTER TABLE work_orders ADD COLUMN version INTEGER NOT NULL DEFAULT 1")
            db.execSQL("ALTER TABLE work_orders ADD COLUMN sort_no INTEGER NOT NULL DEFAULT 0")
            db.execSQL("ALTER TABLE work_orders ADD COLUMN reason TEXT NOT NULL DEFAULT ''")
            db.execSQL("ALTER TABLE captures ADD COLUMN house_photo_path TEXT NOT NULL DEFAULT ''")
            db.execSQL("ALTER TABLE captures ADD COLUMN locked_at TEXT NOT NULL DEFAULT ''")
            db.execSQL("ALTER TABLE captures ADD COLUMN age_ms INTEGER NOT NULL DEFAULT 0")
            db.execSQL("ALTER TABLE captures ADD COLUMN precise INTEGER NOT NULL DEFAULT 0")
            db.execSQL("ALTER TABLE captures ADD COLUMN mock INTEGER NOT NULL DEFAULT 0")
        }
    }

    @Synchronized
    fun replaceWorkOrders(username: String, rows: List<TitikMeterWorkOrder>) {
        val normalizedOwner = owner(username)
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.delete(
                "work_orders",
                "owner=? AND id NOT IN (SELECT work_order_id FROM captures WHERE owner=? AND synced=0)",
                arrayOf(normalizedOwner, normalizedOwner)
            )
            rows.forEach { row ->
                db.insertWithOnConflict("work_orders", null, ContentValues().apply {
                    put("owner", normalizedOwner)
                    put("id", row.id)
                    put("project_id", row.projectId)
                    put("project_code", row.projectCode)
                    put("project_name", row.projectName)
                    put("work_order_number", row.workOrderNumber)
                    put("meter_number", row.meterNumber)
                    put("idpel", row.idpel)
                    put("customer_name", row.customerName)
                    put("address", row.address)
                    put("status", row.status.lowercase(Locale.US))
                    put("scheduled_date", row.scheduledDate)
                    put("updated_at", row.updatedAt)
                    put("version", row.version)
                    put("sort_no", row.sortNo)
                    put("reason", row.reason)
                }, SQLiteDatabase.CONFLICT_REPLACE)
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    @Synchronized
    fun activeWorkOrders(username: String): List<TitikMeterWorkOrder> = readableDatabase.rawQuery(
        """SELECT * FROM work_orders
            WHERE owner=? AND status NOT IN ('completed','cancelled')
            ORDER BY UPPER(project_code),
                CASE WHEN sort_no<=0 THEN 1 ELSE 0 END,
                sort_no,
                work_order_number,
                id""".trimIndent(),
        arrayOf(owner(username))
    ).use { cursor -> buildList { while (cursor.moveToNext()) add(cursor.toWorkOrder()) } }

    @Synchronized
    fun saveCapture(username: String, capture: TitikMeterCapture) {
        val normalizedOwner = owner(username)
        val obsolete = readableDatabase.rawQuery(
            "SELECT id,photo_path,house_photo_path FROM captures WHERE owner=? AND work_order_id=? AND synced=0",
            arrayOf(normalizedOwner, capture.workOrderId)
        ).use { cursor -> buildList {
            while (cursor.moveToNext()) add(Triple(cursor.getString(0), cursor.getString(1), cursor.getString(2)))
        } }
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.delete("captures", "owner=? AND work_order_id=? AND synced=0", arrayOf(normalizedOwner, capture.workOrderId))
            db.insertOrThrow("captures", null, ContentValues().apply {
                put("id", capture.id)
                put("owner", normalizedOwner)
                put("work_order_id", capture.workOrderId)
                put("photo_path", capture.photoPath)
                put("house_photo_path", capture.housePhotoPath)
                capture.latitude?.let { put("latitude", it) }
                capture.longitude?.let { put("longitude", it) }
                capture.accuracy?.let { put("accuracy", it) }
                put("captured_at", capture.capturedAt)
                put("locked_at", capture.lockedAt)
                put("age_ms", capture.ageMs)
                put("precise", if (capture.precise) 1 else 0)
                put("mock", if (capture.mock) 1 else 0)
                put("synced", if (capture.synced) 1 else 0)
                put("remote_photo_path", capture.remotePhotoPath)
                put("last_error", capture.lastError)
            })
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
        obsolete.filterNot { it.first == capture.id }.forEach { (_, meterPath, housePath) ->
            runCatching { File(meterPath).takeIf(File::exists)?.delete() }
            runCatching { File(housePath).takeIf(File::exists)?.delete() }
        }
    }

    @Synchronized
    fun capturesByWorkOrder(username: String): Map<String, TitikMeterCapture> = readableDatabase.rawQuery(
        "SELECT * FROM captures WHERE owner=? AND synced=0 ORDER BY captured_at DESC",
        arrayOf(owner(username))
    ).use { cursor -> buildMap {
        while (cursor.moveToNext()) {
            val capture = cursor.toCapture()
            if (!containsKey(capture.workOrderId)) put(capture.workOrderId, capture)
        }
    } }

    @Synchronized
    fun pendingCaptures(username: String): List<TitikMeterCapture> = readableDatabase.rawQuery(
        "SELECT * FROM captures WHERE owner=? AND synced=0 ORDER BY captured_at,id",
        arrayOf(owner(username))
    ).use { cursor -> buildList { while (cursor.moveToNext()) add(cursor.toCapture()) } }

    @Synchronized
    fun updateLocation(
        username: String,
        captureId: String,
        latitude: Double,
        longitude: Double,
        accuracy: Float,
        capturedAt: String,
        lockedAt: String,
        ageMs: Int,
        mock: Boolean
    ) {
        writableDatabase.update("captures", ContentValues().apply {
            put("latitude", latitude)
            put("longitude", longitude)
            put("accuracy", accuracy)
            put("captured_at", capturedAt)
            put("locked_at", lockedAt)
            put("age_ms", ageMs)
            put("precise", if (accuracy > 0f && accuracy < 10f) 1 else 0)
            put("mock", if (mock) 1 else 0)
            put("last_error", "")
        }, "owner=? AND id=? AND synced=0", arrayOf(owner(username), captureId))
    }

    @Synchronized
    fun markSynced(username: String, captureId: String, remotePhotoPath: String) {
        val db = writableDatabase
        val normalizedOwner = owner(username)
        db.beginTransaction()
        try {
            val updated = db.update("captures", ContentValues().apply {
                put("synced", 1)
                put("remote_photo_path", remotePhotoPath)
                put("last_error", "")
            }, "owner=? AND id=? AND synced=0", arrayOf(normalizedOwner, captureId))
            if (updated > 0) {
                // An acknowledged WO is complete even if the next list refresh is offline.
                db.update("work_orders", ContentValues().apply { put("status", "completed") },
                    "owner=? AND id=(SELECT work_order_id FROM captures WHERE owner=? AND id=?)",
                    arrayOf(normalizedOwner, normalizedOwner, captureId))
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    @Synchronized
    fun markError(username: String, captureId: String, message: String) {
        writableDatabase.update("captures", ContentValues().apply {
            put("last_error", message.take(240))
        }, "owner=? AND id=? AND synced=0", arrayOf(owner(username), captureId))
    }

    @Synchronized
    fun markSyncCompleted(username: String, timestamp: String = receiptIsoDate()) {
        writableDatabase.insertWithOnConflict("sync_meta", null, ContentValues().apply {
            put("owner", owner(username))
            put("last_sync_at", timestamp)
        }, SQLiteDatabase.CONFLICT_REPLACE)
    }

    @Synchronized
    fun summary(username: String): TitikMeterSummary {
        val normalizedOwner = owner(username)
        val active = readableDatabase.rawQuery(
            "SELECT count(*) FROM work_orders WHERE owner=? AND status NOT IN ('completed','cancelled')",
            arrayOf(normalizedOwner)
        ).use { it.moveToFirst(); it.getInt(0) }
        val pending = readableDatabase.rawQuery(
            "SELECT count(*) FROM captures WHERE owner=? AND synced=0",
            arrayOf(normalizedOwner)
        ).use { it.moveToFirst(); it.getInt(0) }
        val lastSync = readableDatabase.rawQuery(
            "SELECT last_sync_at FROM sync_meta WHERE owner=?",
            arrayOf(normalizedOwner)
        ).use { if (it.moveToFirst()) it.getString(0).orEmpty() else "" }
        return TitikMeterSummary(active, pending, lastSync)
    }

    private fun owner(username: String) = username.trim().uppercase(Locale.US)

    private fun Cursor.toWorkOrder() = TitikMeterWorkOrder(
        id = string("id"),
        projectId = string("project_id"),
        projectCode = string("project_code"),
        projectName = string("project_name"),
        workOrderNumber = string("work_order_number"),
        meterNumber = string("meter_number"),
        idpel = string("idpel"),
        customerName = string("customer_name"),
        address = string("address"),
        status = string("status"),
        scheduledDate = string("scheduled_date"),
        updatedAt = string("updated_at"),
        version = getInt(getColumnIndexOrThrow("version")),
        sortNo = getInt(getColumnIndexOrThrow("sort_no")),
        reason = string("reason")
    )

    private fun Cursor.toCapture() = TitikMeterCapture(
        id = string("id"),
        workOrderId = string("work_order_id"),
        owner = string("owner"),
        photoPath = string("photo_path"),
        housePhotoPath = string("house_photo_path"),
        latitude = nullableDouble("latitude"),
        longitude = nullableDouble("longitude"),
        accuracy = nullableDouble("accuracy")?.toFloat(),
        capturedAt = string("captured_at"),
        lockedAt = string("locked_at"),
        ageMs = getInt(getColumnIndexOrThrow("age_ms")),
        precise = getInt(getColumnIndexOrThrow("precise")) == 1,
        mock = getInt(getColumnIndexOrThrow("mock")) == 1,
        synced = getInt(getColumnIndexOrThrow("synced")) == 1,
        remotePhotoPath = string("remote_photo_path"),
        lastError = string("last_error")
    )

    private fun Cursor.string(column: String) = getString(getColumnIndexOrThrow(column)).orEmpty()
    private fun Cursor.nullableDouble(column: String): Double? {
        val index = getColumnIndexOrThrow(column)
        return if (isNull(index)) null else getDouble(index)
    }
}
