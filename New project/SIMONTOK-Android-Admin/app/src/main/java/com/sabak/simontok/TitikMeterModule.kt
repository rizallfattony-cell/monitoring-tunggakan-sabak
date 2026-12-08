package com.sabak.simontok

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.BitmapFactory
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Assignment
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Sync
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import java.io.File
import java.util.Locale
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val TitikMeterTeal = Color(0xFF00546D)
private val TitikMeterAccent = Color(0xFF13AFC4)
private val TitikMeterBackground = Color(0xFFF6FBFE)
private val TitikMeterText = Color(0xFF0F172A)
private val TitikMeterMuted = Color(0xFF667085)
private val TitikMeterLine = Color(0xFFD7E0EA)
private val TitikMeterPending = Color(0xFFFFF6D8)
private val TitikMeterSuccess = Color(0xFFEAF7EE)

@Composable
internal fun TitikMeterHomeCard(summary: TitikMeterSummary, onOpen: () -> Unit) {
    val status = when {
        summary.pendingCount > 0 -> "${summary.pendingCount} menunggu sinkronisasi"
        summary.activeCount > 0 -> "Siap dikerjakan"
        else -> "Tidak ada WO aktif"
    }
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 10.dp, vertical = 5.dp)
            .clickable(onClick = onOpen),
        shape = RoundedCornerShape(12.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = androidx.compose.foundation.BorderStroke(1.dp, TitikMeterLine)
    ) {
        Row(
            Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(
                Modifier.size(42.dp).background(Color(0xFFE8F8FB), RoundedCornerShape(10.dp)),
                contentAlignment = Alignment.Center
            ) {
                Icon(Icons.Outlined.LocationOn, contentDescription = null, tint = TitikMeterAccent)
            }
            Column(Modifier.weight(1f)) {
                Text("Titik Meter", color = TitikMeterText, fontSize = 14.sp, fontWeight = FontWeight.Black)
                Text(status, color = TitikMeterMuted, fontSize = 11.sp, maxLines = 1)
            }
            Column(horizontalAlignment = Alignment.End) {
                Text("${summary.activeCount}", color = TitikMeterTeal, fontSize = 20.sp, fontWeight = FontWeight.Black)
                Text("WO aktif", color = TitikMeterMuted, fontSize = 10.sp)
            }
        }
    }
}

@Composable
internal fun TitikMeterModuleDialog(
    username: String,
    api: SupabaseApi,
    store: TitikMeterStore,
    freshSession: () -> UserSession,
    onSummaryChanged: (TitikMeterSummary) -> Unit,
    onDismiss: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var workOrders by remember(username) { mutableStateOf(store.activeWorkOrders(username)) }
    var captures by remember(username) { mutableStateOf(store.capturesByWorkOrder(username)) }
    var summary by remember(username) { mutableStateOf(store.summary(username)) }
    var message by remember { mutableStateOf("Menampilkan data yang tersimpan di perangkat.") }
    var syncing by remember { mutableStateOf(false) }
    var pendingWorkOrder by remember { mutableStateOf<TitikMeterWorkOrder?>(null) }
    var pendingPhoto by remember { mutableStateOf<File?>(null) }
    var pendingPhotoKind by remember { mutableStateOf("meter") }
    var pendingLocationCapture by remember { mutableStateOf<TitikMeterCapture?>(null) }
    var permissionSequence by remember { mutableIntStateOf(0) }

    fun refreshLocal() {
        workOrders = store.activeWorkOrders(username)
        captures = store.capturesByWorkOrder(username)
        summary = store.summary(username)
        onSummaryChanged(summary)
    }

    fun saveLocation(capture: TitikMeterCapture) {
        resolveTitikMeterLocation(context) { location ->
            if (location == null) {
                message = "GPS belum mendapatkan posisi. Coba di area terbuka."
            } else if (isMockLocation(location)) {
                message = "Lokasi tiruan ditolak. Matikan aplikasi lokasi palsu."
            } else if (location.accuracy <= 0f || location.accuracy >= 10f) {
                message = "Akurasi ${String.format(Locale.US, "%.1f", location.accuracy)} m. Coba lagi sampai di bawah 10 m."
            } else {
                val lockedAt = receiptIsoDate()
                store.updateLocation(
                    username, capture.id, location.latitude, location.longitude, location.accuracy,
                    lockedAt, lockedAt, 0, false
                )
                refreshLocal()
                message = "GPS terkunci. Akurasi ${String.format(Locale.US, "%.1f", location.accuracy)} m."
            }
        }
    }

    val takePicture = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { saved ->
        val order = pendingWorkOrder
        val photo = pendingPhoto
        if (!saved || order == null || photo == null) {
            photo?.delete()
            message = "Pengambilan foto dibatalkan."
        } else {
            val previous = captures[order.id]
            val replacedPath = if (pendingPhotoKind == "meter") previous?.photoPath else previous?.housePhotoPath
            val capture = TitikMeterCapture(
                id = previous?.id ?: UUID.randomUUID().toString(),
                workOrderId = order.id,
                owner = username,
                photoPath = if (pendingPhotoKind == "meter") photo.absolutePath else previous?.photoPath.orEmpty(),
                housePhotoPath = if (pendingPhotoKind == "house") photo.absolutePath else previous?.housePhotoPath.orEmpty(),
                latitude = previous?.latitude,
                longitude = previous?.longitude,
                accuracy = previous?.accuracy,
                capturedAt = previous?.capturedAt ?: receiptIsoDate(),
                lockedAt = previous?.lockedAt.orEmpty(),
                ageMs = previous?.ageMs ?: 0,
                precise = previous?.precise ?: false,
                mock = previous?.mock ?: false,
                synced = false,
                remotePhotoPath = "",
                lastError = ""
            )
            store.saveCapture(username, capture)
            if (!replacedPath.isNullOrBlank() && replacedPath != photo.absolutePath) runCatching { File(replacedPath).delete() }
            refreshLocal()
            message = "Foto ${if (pendingPhotoKind == "meter") "meter" else "bangunan"} tersimpan offline."
        }
        pendingWorkOrder = null
        pendingPhoto = null
    }

    val requestPermissions = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        val cameraGranted = result[Manifest.permission.CAMERA] == true || hasPermission(context, Manifest.permission.CAMERA)
        if (cameraGranted) {
            permissionSequence += 1
        } else {
            message = "Izin kamera diperlukan untuk merekam Titik Meter."
        }
    }

    val requestLocationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        val granted = result[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            result[Manifest.permission.ACCESS_COARSE_LOCATION] == true || hasLocationPermission(context)
        val capture = pendingLocationCapture
        pendingLocationCapture = null
        if (granted && capture != null) saveLocation(capture)
        else message = "Izin lokasi presisi diperlukan untuk mengunci Titik Meter."
    }

    LaunchedEffect(permissionSequence) {
        if (permissionSequence == 0) return@LaunchedEffect
        val order = pendingWorkOrder ?: return@LaunchedEffect
        val photo = createTitikMeterPhotoFile(context, username, order.id, pendingPhotoKind)
        pendingPhoto = photo
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", photo)
        takePicture.launch(uri)
    }

    val synchronize: () -> Unit = {
        if (!syncing) {
            syncing = true
            message = "Menyinkronkan WO, foto, dan koordinat..."
            scope.launch {
                val result = withContext(Dispatchers.IO) {
                    runCatching {
                        val session = freshSession()
                        TitikMeterSync.run(context, username, session.accessToken, api)
                    }
                }
                result.onSuccess {
                    workOrders = it.workOrders
                    captures = it.captures
                    summary = it.summary
                    message = it.message
                    onSummaryChanged(it.summary)
                }.onFailure {
                    refreshLocal()
                    message = it.message ?: "Sinkronisasi belum berhasil. Data offline tetap tersimpan."
                }
                syncing = false
            }
        }
    }

    LaunchedEffect(username) { synchronize() }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = true)
    ) {
        Surface(Modifier.fillMaxSize(), color = TitikMeterBackground) {
            Column(Modifier.fillMaxSize()) {
                Row(
                    Modifier.fillMaxWidth().background(TitikMeterTeal).padding(horizontal = 8.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = onDismiss) {
                        Icon(Icons.Outlined.ArrowBack, contentDescription = "Kembali", tint = Color.White)
                    }
                    Column(Modifier.weight(1f)) {
                        Text("Titik Meter", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.Black)
                        Text("Work order lapangan", color = Color(0xFFBDEEF4), fontSize = 11.sp)
                    }
                    IconButton(onClick = synchronize, enabled = !syncing) {
                        if (syncing) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
                        else Icon(Icons.Outlined.Sync, contentDescription = "Sinkronkan", tint = Color.White)
                    }
                }

                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    TitikMeterSummaryCard("WO aktif", summary.activeCount, Modifier.weight(1f), TitikMeterTeal)
                    TitikMeterSummaryCard("Menunggu sinkron", summary.pendingCount, Modifier.weight(1f), Color(0xFFD97706))
                }

                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 10.dp).background(
                        if (summary.pendingCount > 0) TitikMeterPending else TitikMeterSuccess,
                        RoundedCornerShape(8.dp)
                    ).padding(horizontal = 11.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(
                        if (summary.pendingCount > 0) Icons.Outlined.CloudOff else Icons.Outlined.CheckCircle,
                        contentDescription = null,
                        tint = if (summary.pendingCount > 0) Color(0xFFD97706) else Color(0xFF16804A),
                        modifier = Modifier.size(17.dp)
                    )
                    Text(message, color = TitikMeterText, fontSize = 11.sp, modifier = Modifier.weight(1f))
                }

                if (workOrders.isEmpty()) {
                    Box(Modifier.weight(1f).fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Icon(Icons.Outlined.Assignment, contentDescription = null, tint = TitikMeterLine, modifier = Modifier.size(48.dp))
                            Text("Belum ada WO aktif", color = TitikMeterText, fontWeight = FontWeight.Bold)
                            Text("WO akan muncul setelah akun Anda ditambahkan ke project.", color = TitikMeterMuted, fontSize = 12.sp)
                        }
                    }
                } else {
                    LazyColumn(
                        Modifier.weight(1f).fillMaxWidth().padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        items(workOrders, key = { it.id }) { order ->
                            TitikMeterWorkOrderCard(
                                order = order,
                                capture = captures[order.id],
                                onCapture = { kind ->
                                    pendingWorkOrder = order
                                    pendingPhotoKind = kind
                                    if (hasPermission(context, Manifest.permission.CAMERA)) {
                                        permissionSequence += 1
                                    } else {
                                        requestPermissions.launch(arrayOf(Manifest.permission.CAMERA))
                                    }
                                },
                                onRefreshLocation = {
                                    val current = captures[order.id] ?: TitikMeterCapture(
                                        id = UUID.randomUUID().toString(), workOrderId = order.id, owner = username,
                                        photoPath = "", housePhotoPath = "", latitude = null, longitude = null,
                                        accuracy = null, capturedAt = receiptIsoDate(), lockedAt = "", ageMs = 0,
                                        precise = false, mock = false, synced = false, remotePhotoPath = "", lastError = ""
                                    ).also { store.saveCapture(username, it); refreshLocal() }
                                    if (hasLocationPermission(context)) {
                                        saveLocation(current)
                                    } else {
                                        pendingLocationCapture = current
                                        requestLocationPermission.launch(arrayOf(
                                            Manifest.permission.ACCESS_FINE_LOCATION,
                                            Manifest.permission.ACCESS_COARSE_LOCATION
                                        ))
                                    }
                                }
                            )
                        }
                        item { Spacer(Modifier.height(8.dp)) }
                    }
                }
            }
        }
    }
}

@Composable
private fun TitikMeterSummaryCard(label: String, value: Int, modifier: Modifier, color: Color) {
    Card(
        modifier = modifier,
        shape = RoundedCornerShape(8.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = androidx.compose.foundation.BorderStroke(1.dp, TitikMeterLine)
    ) {
        Column(Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
            Text(label, color = TitikMeterMuted, fontSize = 10.sp, fontWeight = FontWeight.Bold)
            Text("$value", color = color, fontSize = 22.sp, fontWeight = FontWeight.Black)
        }
    }
}

@Composable
private fun TitikMeterWorkOrderCard(
    order: TitikMeterWorkOrder,
    capture: TitikMeterCapture?,
    onCapture: (String) -> Unit,
    onRefreshLocation: () -> Unit
) {
    val meterBitmap = remember(capture?.photoPath) {
        capture?.photoPath?.let { path -> runCatching { BitmapFactory.decodeFile(path)?.asImageBitmap() }.getOrNull() }
    }
    val houseBitmap = remember(capture?.housePhotoPath) {
        capture?.housePhotoPath?.let { path -> runCatching { BitmapFactory.decodeFile(path)?.asImageBitmap() }.getOrNull() }
    }
    Card(
        shape = RoundedCornerShape(10.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = androidx.compose.foundation.BorderStroke(1.dp, TitikMeterLine)
    ) {
        Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Column(Modifier.weight(1f)) {
                    Text(
                        listOf(order.projectCode, order.workOrderNumber).filter(String::isNotBlank).joinToString(" • ").ifBlank { "Work order" },
                        color = TitikMeterAccent,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Black
                    )
                    Text(order.meterNumber.ifBlank { order.idpel }, color = TitikMeterText, fontSize = 17.sp, fontWeight = FontWeight.Black)
                    if (order.customerName.isNotBlank()) Text(order.customerName, color = TitikMeterText, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    if (order.address.isNotBlank()) Text(order.address, color = TitikMeterMuted, fontSize = 11.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    meterBitmap?.let { bitmap -> TitikMeterPhoto(bitmap, "Foto meter ${order.meterNumber}") }
                    houseBitmap?.let { bitmap -> TitikMeterPhoto(bitmap, "Foto bangunan ${order.meterNumber}") }
                }
            }

            if (capture != null) {
                val statusText = when {
                    capture.synced -> "Tersinkron"
                    capture.photoPath.isBlank() || capture.housePhotoPath.isBlank() -> "Dua foto belum lengkap"
                    !capture.precise || capture.latitude == null || capture.longitude == null -> "GPS belum memenuhi syarat"
                    else -> "Menunggu sinkronisasi"
                }
                val statusColor = if (capture.synced) Color(0xFF16804A) else Color(0xFFD97706)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(Modifier.size(7.dp).background(statusColor, RoundedCornerShape(50)))
                    Text(statusText, color = statusColor, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                    capture.latitude?.let { latitude ->
                        Text(
                            String.format(Locale.US, "%.6f, %.6f", latitude, capture.longitude),
                            color = TitikMeterMuted,
                            fontSize = 10.sp,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
                if (capture.lastError.isNotBlank()) Text(capture.lastError, color = Color(0xFFB42318), fontSize = 10.sp)
            }

            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Button(
                    onClick = { onCapture("meter") },
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(containerColor = TitikMeterTeal),
                    shape = RoundedCornerShape(8.dp)
                ) {
                    Icon(Icons.Outlined.CameraAlt, contentDescription = null, modifier = Modifier.size(17.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(if (capture?.photoPath.isNullOrBlank()) "Foto meter" else "Ulang meter", fontSize = 10.sp)
                }
                Button(
                    onClick = { onCapture("house") },
                    modifier = Modifier.weight(1f),
                    colors = ButtonDefaults.buttonColors(containerColor = TitikMeterAccent),
                    shape = RoundedCornerShape(8.dp)
                ) {
                    Icon(Icons.Outlined.CameraAlt, contentDescription = null, modifier = Modifier.size(17.dp))
                    Spacer(Modifier.width(5.dp))
                    Text(if (capture?.housePhotoPath.isNullOrBlank()) "Foto bangunan" else "Ulang bangunan", fontSize = 10.sp)
                }
            }
            OutlinedButton(onClick = onRefreshLocation, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(8.dp)) {
                Icon(Icons.Outlined.LocationOn, contentDescription = null, modifier = Modifier.size(17.dp))
                Spacer(Modifier.width(5.dp))
                Text(if (capture?.precise == true) "Perbarui GPS" else "Ambil GPS", fontSize = 11.sp)
            }
        }
    }
}

@Composable
private fun TitikMeterPhoto(bitmap: androidx.compose.ui.graphics.ImageBitmap, description: String) {
    Image(
        bitmap = bitmap,
        contentDescription = description,
        modifier = Modifier.size(64.dp).clip(RoundedCornerShape(8.dp)).border(1.dp, TitikMeterLine, RoundedCornerShape(8.dp)),
        contentScale = ContentScale.Crop
    )
}

private fun createTitikMeterPhotoFile(context: Context, username: String, workOrderId: String, kind: String): File {
    val owner = username.lowercase(Locale.US).replace(Regex("[^a-z0-9._-]"), "_")
    val directory = File(context.filesDir, "titik_meter_photos/$owner").apply { mkdirs() }
    return File(directory, "$workOrderId-$kind-${System.currentTimeMillis()}.jpg").apply { createNewFile() }
}

private fun hasPermission(context: Context, permission: String) =
    ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

private fun hasLocationPermission(context: Context) =
    hasPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) ||
        hasPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION)

@Suppress("DEPRECATION")
private fun isMockLocation(location: Location): Boolean =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) location.isMock else location.isFromMockProvider

@Suppress("DEPRECATION", "MissingPermission")
private fun resolveTitikMeterLocation(context: Context, onResult: (Location?) -> Unit) {
    if (!hasLocationPermission(context)) {
        onResult(null)
        return
    }
    val manager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
    val provider = when {
        manager.isProviderEnabled(LocationManager.GPS_PROVIDER) -> LocationManager.GPS_PROVIDER
        manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
        else -> null
    }
    if (provider == null) {
        val fallback = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
            .mapNotNull { runCatching { manager.getLastKnownLocation(it) }.getOrNull() }
            .maxByOrNull(Location::getTime)
        onResult(fallback)
        return
    }
    val delivered = AtomicBoolean(false)
    val handler = Handler(Looper.getMainLooper())
    fun deliver(location: Location?) {
        if (delivered.compareAndSet(false, true)) onResult(location)
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        manager.getCurrentLocation(provider, null, ContextCompat.getMainExecutor(context), ::deliver)
        handler.postDelayed({
            val fallback = runCatching { manager.getLastKnownLocation(provider) }.getOrNull()
            deliver(fallback)
        }, 12_000)
    } else {
        val listener = object : LocationListener {
            override fun onLocationChanged(location: Location) {
                manager.removeUpdates(this)
                deliver(location)
            }
            override fun onProviderDisabled(provider: String) = Unit
            override fun onProviderEnabled(provider: String) = Unit
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
        }
        manager.requestSingleUpdate(provider, listener, Looper.getMainLooper())
        handler.postDelayed({
            manager.removeUpdates(listener)
            val fallback = runCatching { manager.getLastKnownLocation(provider) }.getOrNull()
            deliver(fallback)
        }, 12_000)
    }
}
