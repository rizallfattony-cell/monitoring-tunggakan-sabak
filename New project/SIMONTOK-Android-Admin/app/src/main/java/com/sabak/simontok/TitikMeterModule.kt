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
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Assignment
import androidx.compose.material.icons.outlined.CameraAlt
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.KeyboardArrowRight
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
import androidx.compose.runtime.DisposableEffect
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

private sealed interface TitikMeterLocationState {
    data object Idle : TitikMeterLocationState
    data class Searching(val bestAccuracy: Float? = null) : TitikMeterLocationState
    data class Success(val accuracy: Float) : TitikMeterLocationState
    data class Error(val message: String) : TitikMeterLocationState
}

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
    val listState = rememberLazyListState()
    var workOrders by remember(username) { mutableStateOf(store.activeWorkOrders(username)) }
    var captures by remember(username) { mutableStateOf(store.capturesByWorkOrder(username)) }
    var summary by remember(username) { mutableStateOf(store.summary(username)) }
    var message by remember { mutableStateOf("Menampilkan data yang tersimpan di perangkat.") }
    var syncAction by remember { mutableStateOf<TitikMeterSyncAction?>(null) }
    var sentFromDetail by remember { mutableStateOf(false) }
    val sending = syncAction is TitikMeterSyncAction.Send
    val syncing = syncAction != null
    var pendingWorkOrder by remember { mutableStateOf<TitikMeterWorkOrder?>(null) }
    var pendingPhoto by remember { mutableStateOf<File?>(null) }
    var pendingPhotoKind by remember { mutableStateOf("house") }
    var pendingLocationCapture by remember { mutableStateOf<TitikMeterCapture?>(null) }
    var permissionSequence by remember { mutableIntStateOf(0) }
    var selectedWorkOrderId by remember { mutableStateOf<String?>(null) }
    var locationState by remember { mutableStateOf<TitikMeterLocationState>(TitikMeterLocationState.Idle) }
    var cancelLocationSearch by remember { mutableStateOf<(() -> Unit)?>(null) }
    var photoError by remember(selectedWorkOrderId) { mutableStateOf<String?>(null) }

    DisposableEffect(username) {
        onDispose { cancelLocationSearch?.invoke() }
    }

    fun refreshLocal() {
        workOrders = store.activeWorkOrders(username)
        captures = store.capturesByWorkOrder(username)
        summary = store.summary(username)
        onSummaryChanged(summary)
    }

    fun saveLocation(capture: TitikMeterCapture) {
        cancelLocationSearch?.invoke()
        locationState = TitikMeterLocationState.Searching()
        cancelLocationSearch = resolveTitikMeterLocation(
            context = context,
            onProgress = { accuracy ->
                locationState = TitikMeterLocationState.Searching(accuracy)
            }
        ) { location ->
            cancelLocationSearch = null
            if (location == null) {
                locationState = TitikMeterLocationState.Error("GPS belum mendapatkan posisi. Coba di area terbuka.")
            } else if (isMockLocation(location)) {
                locationState = TitikMeterLocationState.Error("Lokasi tiruan ditolak. Matikan aplikasi lokasi palsu.")
            } else if (location.accuracy <= 0f || location.accuracy >= 10f) {
                locationState = TitikMeterLocationState.Error(
                    "Akurasi ${String.format(Locale.US, "%.1f", location.accuracy)} m. Coba lagi sampai di bawah 10 m."
                )
            } else {
                val lockedAt = receiptIsoDate()
                store.updateLocation(
                    username, capture.id, location.latitude, location.longitude, location.accuracy,
                    lockedAt, lockedAt, 0, false
                )
                refreshLocal()
                locationState = TitikMeterLocationState.Success(location.accuracy)
            }
        }
    }

    val takePicture = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { saved ->
        val order = pendingWorkOrder
        val photo = pendingPhoto
        if (!saved || order == null || photo == null || photo.length() == 0L) {
            photo?.delete()
            if (saved) photoError = "Foto tidak tersimpan. Ambil foto rumah lagi."
        } else {
            val previous = captures[order.id]
            val replacedPath = previous?.housePhotoPath
            val capture = TitikMeterCapture(
                id = previous?.id ?: UUID.randomUUID().toString(),
                workOrderId = order.id,
                owner = username,
                photoPath = previous?.photoPath.orEmpty(),
                housePhotoPath = photo.absolutePath,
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
        }
        pendingWorkOrder = null
        pendingPhoto = null
    }

    val requestPermissions = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        val cameraGranted = result[Manifest.permission.CAMERA] == true || hasPermission(context, Manifest.permission.CAMERA)
        if (cameraGranted) {
            permissionSequence += 1
        } else {
            photoError = "Izin kamera diperlukan untuk mengambil foto rumah."
        }
    }

    val requestLocationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        val granted = result[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            result[Manifest.permission.ACCESS_COARSE_LOCATION] == true || hasLocationPermission(context)
        val capture = pendingLocationCapture
        pendingLocationCapture = null
        if (granted && capture != null) saveLocation(capture)
        else {
            locationState = TitikMeterLocationState.Error("Izin lokasi presisi diperlukan untuk mengunci Titik Meter.")
        }
    }

    LaunchedEffect(permissionSequence) {
        if (permissionSequence == 0) return@LaunchedEffect
        val order = pendingWorkOrder ?: return@LaunchedEffect
        val photo = createTitikMeterPhotoFile(context, username, order.id, pendingPhotoKind)
        pendingPhoto = photo
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", photo)
        takePicture.launch(uri)
    }

    fun synchronize(action: TitikMeterSyncAction) {
        if (syncAction != null) return
        val target = if (action is TitikMeterSyncAction.Send) {
            val capture = captures[action.workOrderId] ?: return
            if (!action.accepts(capture) || locationState is TitikMeterLocationState.Searching) return
            capture
        } else null
        syncAction = action
        sentFromDetail = false
        message = if (action == TitikMeterSyncAction.Refresh) "Memperbarui daftar WO..." else "Mengirim hasil WO..."
        scope.launch {
            val result = withContext(Dispatchers.IO) {
                runCatching {
                    val session = freshSession()
                    TitikMeterSync.run(store, username, session.accessToken, api, action)
                }.onFailure { error ->
                    if (target != null) store.markError(username, target.id, error.titikMeterSendError())
                }
            }
            refreshLocal()
            message = result.fold(
                onSuccess = {
                    if (target != null) {
                        sentFromDetail = true
                        selectedWorkOrderId = null
                    }
                    it
                },
                onFailure = {
                    if (target != null) "WO belum terkirim. Data tersimpan di perangkat."
                    else it.message ?: "Sinkronisasi belum berhasil. Data offline tetap tersimpan."
                }
            )
            syncAction = null
        }
    }

    LaunchedEffect(username) { synchronize(TitikMeterSyncAction.Refresh) }

    val orderedWorkOrders = remember(workOrders) {
        workOrders.sortedWith(
            compareBy<TitikMeterWorkOrder> { it.projectCode.trim().uppercase(Locale.US) }
                .thenBy { if (it.sortNo > 0) it.sortNo else Int.MAX_VALUE }
                .thenBy { it.workOrderNumber }
        )
    }
    val selectedOrder = orderedWorkOrders.firstOrNull { it.id == selectedWorkOrderId }
    LaunchedEffect(orderedWorkOrders, selectedWorkOrderId) {
        if (selectedWorkOrderId != null && selectedOrder == null) selectedWorkOrderId = null
    }

    fun closeDetailOrModule() {
        if (syncAction is TitikMeterSyncAction.Send) return
        cancelLocationSearch?.invoke()
        cancelLocationSearch = null
        locationState = TitikMeterLocationState.Idle
        if (selectedOrder != null) selectedWorkOrderId = null else onDismiss()
    }

    Dialog(
        onDismissRequest = ::closeDetailOrModule,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = true)
    ) {
        Surface(Modifier.fillMaxSize(), color = TitikMeterBackground) {
            Column(Modifier.fillMaxSize()) {
                Row(
                    Modifier.fillMaxWidth().background(TitikMeterTeal).padding(horizontal = 8.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = ::closeDetailOrModule, enabled = !sending) {
                        Icon(Icons.Outlined.ArrowBack, contentDescription = "Kembali", tint = Color.White)
                    }
                    Column(Modifier.weight(1f)) {
                        Text(
                            selectedOrder?.customerName?.ifBlank { "Detail WO" } ?: "Titik Meter",
                            color = Color.White,
                            fontSize = 18.sp,
                            fontWeight = FontWeight.Black,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            selectedOrder?.let { "IDPEL ${it.idpel}" } ?: "Daftar work order lapangan",
                            color = Color(0xFFBDEEF4),
                            fontSize = 11.sp
                        )
                    }
                    if (selectedOrder == null) {
                        IconButton(onClick = { synchronize(TitikMeterSyncAction.SendAll) }, enabled = !syncing) {
                            if (syncing) CircularProgressIndicator(Modifier.size(20.dp), color = Color.White, strokeWidth = 2.dp)
                            else Icon(Icons.Outlined.Sync, contentDescription = "Sinkronkan semua WO lengkap", tint = Color.White)
                        }
                    }
                }

                if (selectedOrder != null) {
                    TitikMeterWorkOrderDetail(
                        order = selectedOrder,
                        capture = captures[selectedOrder.id],
                        locationState = locationState,
                        photoError = photoError,
                        syncing = syncing,
                        sending = sending,
                        onSend = { synchronize(TitikMeterSyncAction.Send(selectedOrder.id)) },
                        modifier = Modifier.weight(1f),
                        onCapture = { _ ->
                            photoError = null
                            pendingWorkOrder = selectedOrder
                            pendingPhotoKind = "house"
                            if (hasPermission(context, Manifest.permission.CAMERA)) {
                                permissionSequence += 1
                            } else {
                                requestPermissions.launch(arrayOf(Manifest.permission.CAMERA))
                            }
                        },
                        onRefreshLocation = {
                            val current = captures[selectedOrder.id] ?: TitikMeterCapture(
                                id = UUID.randomUUID().toString(), workOrderId = selectedOrder.id, owner = username,
                                photoPath = "", housePhotoPath = "", latitude = null, longitude = null,
                                accuracy = null, capturedAt = receiptIsoDate(), lockedAt = "", ageMs = 0,
                                precise = false, mock = false, synced = false, remotePhotoPath = "", lastError = ""
                            ).also { store.saveCapture(username, it); refreshLocal() }
                            if (hasLocationPermission(context)) {
                                saveLocation(current)
                            } else {
                                pendingLocationCapture = current
                                locationState = TitikMeterLocationState.Searching()
                                requestLocationPermission.launch(arrayOf(
                                    Manifest.permission.ACCESS_FINE_LOCATION,
                                    Manifest.permission.ACCESS_COARSE_LOCATION
                                ))
                            }
                        }
                    )
                } else {
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        TitikMeterSummaryCard("WO aktif", summary.activeCount, Modifier.weight(1f), TitikMeterTeal)
                        TitikMeterSummaryCard("Menunggu sinkron", summary.pendingCount, Modifier.weight(1f), Color(0xFFD97706))
                    }

                    val showPending = summary.pendingCount > 0 && !sentFromDetail
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 10.dp).background(
                            if (showPending) TitikMeterPending else TitikMeterSuccess,
                            RoundedCornerShape(8.dp)
                        ).padding(horizontal = 11.dp, vertical = 9.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            if (showPending) Icons.Outlined.CloudOff else Icons.Outlined.CheckCircle,
                            contentDescription = null,
                            tint = if (showPending) Color(0xFFD97706) else Color(0xFF16804A),
                            modifier = Modifier.size(17.dp)
                        )
                        Text(message, color = TitikMeterText, fontSize = 11.sp, modifier = Modifier.weight(1f))
                    }

                    if (orderedWorkOrders.isEmpty()) {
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
                            state = listState,
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            items(orderedWorkOrders, key = { it.id }) { order ->
                                TitikMeterWorkOrderListCard(
                                    order = order,
                                    capture = captures[order.id],
                                    enabled = syncAction != TitikMeterSyncAction.SendAll,
                                    onOpen = {
                                        locationState = TitikMeterLocationState.Idle
                                        selectedWorkOrderId = order.id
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
private fun TitikMeterWorkOrderListCard(
    order: TitikMeterWorkOrder,
    capture: TitikMeterCapture?,
    enabled: Boolean,
    onOpen: () -> Unit
) {
    val statusText = when {
        capture == null -> "Belum dikerjakan"
        capture.lastError.isNotBlank() -> "Belum terkirim"
        capture.housePhotoPath.isBlank() -> "Foto rumah belum ada"
        !capture.hasValidGps() -> "GPS belum siap"
        else -> "Siap dikirim"
    }
    val statusColor = when {
        capture == null -> TitikMeterMuted
        capture.lastError.isNotBlank() -> Color(0xFFB42318)
        else -> Color(0xFFD97706)
    }
    Card(
        modifier = Modifier.fillMaxWidth().clickable(enabled = enabled, onClick = onOpen),
        shape = RoundedCornerShape(10.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = androidx.compose.foundation.BorderStroke(1.dp, TitikMeterLine)
    ) {
        Row(
            Modifier.padding(horizontal = 12.dp, vertical = 11.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    order.customerName.ifBlank { "Nama pelanggan belum tersedia" },
                    color = TitikMeterText,
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Black,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Text(
                    "IDPEL ${order.idpel.ifBlank { "belum tersedia" }}",
                    color = TitikMeterTeal,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    order.address.ifBlank { "Alamat belum tersedia" },
                    color = TitikMeterMuted,
                    fontSize = 12.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "KOLOK ${order.projectCode.ifBlank { "-" }}",
                        color = TitikMeterAccent,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Black
                    )
                    if (order.sortNo > 0) Text("No. ${order.sortNo}", color = TitikMeterMuted, fontSize = 10.sp)
                    Box(Modifier.size(6.dp).background(statusColor, RoundedCornerShape(50)))
                    Text(statusText, color = statusColor, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                }
            }
            Icon(Icons.Outlined.KeyboardArrowRight, contentDescription = "Buka detail", tint = TitikMeterMuted)
        }
    }
}

@Composable
private fun TitikMeterWorkOrderDetail(
    order: TitikMeterWorkOrder,
    capture: TitikMeterCapture?,
    locationState: TitikMeterLocationState,
    photoError: String?,
    syncing: Boolean,
    sending: Boolean,
    onSend: () -> Unit,
    modifier: Modifier = Modifier,
    onCapture: (String) -> Unit,
    onRefreshLocation: () -> Unit
) {
    val houseBitmap = remember(capture?.housePhotoPath) {
        capture?.housePhotoPath?.takeIf(String::isNotBlank)?.let { path ->
            val options = BitmapFactory.Options().apply { inSampleSize = 8 }
            BitmapFactory.decodeFile(path, options)?.asImageBitmap()
        }
    }
    val searching = locationState is TitikMeterLocationState.Searching
    val gpsText = when (locationState) {
        TitikMeterLocationState.Idle -> if (capture?.hasValidGps() == true) {
            "GPS tersimpan dengan akurasi ${String.format(Locale.US, "%.1f", capture.accuracy)} m."
        } else {
            "GPS belum tersimpan. Diperlukan akurasi di bawah 10 m."
        }
        is TitikMeterLocationState.Searching -> locationState.bestAccuracy?.let {
            "Mencari posisi yang lebih akurat. Akurasi terbaik ${String.format(Locale.US, "%.1f", it)} m."
        } ?: "Mencari sinyal GPS. Pastikan GPS aktif dan tunggu di area terbuka."
        is TitikMeterLocationState.Success ->
            "GPS terkunci dengan akurasi ${String.format(Locale.US, "%.1f", locationState.accuracy)} m."
        is TitikMeterLocationState.Error -> locationState.message
    }
    val gpsColor = when (locationState) {
        is TitikMeterLocationState.Success -> Color(0xFF16804A)
        is TitikMeterLocationState.Error -> Color(0xFFB42318)
        is TitikMeterLocationState.Searching -> TitikMeterAccent
        TitikMeterLocationState.Idle -> if (capture?.hasValidGps() == true) Color(0xFF16804A) else TitikMeterMuted
    }

    LazyColumn(
        modifier = modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(10.dp),
                colors = CardDefaults.cardColors(containerColor = Color.White),
                border = androidx.compose.foundation.BorderStroke(1.dp, TitikMeterLine)
            ) {
                Column(Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Text(order.customerName.ifBlank { "Nama pelanggan belum tersedia" }, color = TitikMeterText, fontSize = 17.sp, fontWeight = FontWeight.Black)
                    Text("IDPEL ${order.idpel}", color = TitikMeterAccent, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    Text(order.address.ifBlank { "Alamat belum tersedia" }, color = TitikMeterMuted, fontSize = 12.sp)
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("KOLOK ${order.projectCode.ifBlank { "-" }}", color = TitikMeterText, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                        if (order.sortNo > 0) Text("No. urut ${order.sortNo}", color = TitikMeterMuted, fontSize = 11.sp)
                        Text(order.workOrderNumber, color = TitikMeterMuted, fontSize = 11.sp)
                    }
                }
            }
        }

        item {
            Card(
                shape = RoundedCornerShape(10.dp),
                colors = CardDefaults.cardColors(containerColor = Color.White),
                border = androidx.compose.foundation.BorderStroke(1.dp, TitikMeterLine)
            ) {
                Column(Modifier.padding(13.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(Icons.Outlined.LocationOn, contentDescription = null, tint = gpsColor)
                        Column(Modifier.weight(1f)) {
                            Text("Lokasi pelanggan", color = TitikMeterText, fontSize = 13.sp, fontWeight = FontWeight.Black)
                            Text(gpsText, color = gpsColor, fontSize = 11.sp)
                        }
                    }
                    capture?.latitude?.let { latitude ->
                        Text(
                            String.format(Locale.US, "%.6f, %.6f", latitude, capture.longitude),
                            color = TitikMeterMuted,
                            fontSize = 11.sp
                        )
                    }
                    Button(
                        onClick = onRefreshLocation,
                        enabled = !searching && !syncing,
                        modifier = Modifier.fillMaxWidth(),
                        colors = ButtonDefaults.buttonColors(containerColor = TitikMeterTeal),
                        shape = RoundedCornerShape(8.dp)
                    ) {
                        if (searching) {
                            CircularProgressIndicator(Modifier.size(17.dp), color = Color.White, strokeWidth = 2.dp)
                        } else {
                            Icon(Icons.Outlined.LocationOn, contentDescription = null, modifier = Modifier.size(17.dp))
                        }
                        Spacer(Modifier.width(7.dp))
                        Text(if (searching) "Mencari GPS..." else if (capture?.precise == true) "Perbarui GPS" else "Ambil GPS", fontSize = 11.sp)
                    }
                }
            }
        }

        item {
            Text("Foto rumah", color = TitikMeterText, fontSize = 13.sp, fontWeight = FontWeight.Black)
        }
        item {
            TitikMeterPhotoAction(
                title = "Foto rumah pelanggan",
                bitmap = houseBitmap,
                enabled = !syncing,
                buttonText = if (houseBitmap == null) "Ambil foto rumah" else "Foto ulang",
                modifier = Modifier.fillMaxWidth(),
                onClick = { onCapture("house") }
            )
        }

        item { Spacer(Modifier.height(8.dp)) }
    }

    val ready = capture != null && TitikMeterSyncAction.Send(order.id).accepts(capture) && houseBitmap != null
    val lastError = capture?.lastError.orEmpty()
    val failed = lastError.isNotBlank() && !syncing && !searching
    val status = when {
        sending -> "Mengunggah foto rumah dan menyimpan lokasi..."
        syncing -> "Memperbarui daftar WO..."
        searching -> "Menunggu GPS terkunci."
        failed -> "Belum terkirim. $lastError"
        photoError != null -> photoError
        capture == null -> "GPS dan foto rumah belum tersedia."
        !capture.hasValidGps() -> "GPS presisi belum tersimpan."
        capture.housePhotoPath.isBlank() -> "Foto rumah belum diambil."
        houseBitmap == null -> "Foto rumah tidak terbaca. Ambil foto ulang."
        else -> "GPS dan foto rumah siap dikirim."
    }
    val statusColor = when {
        sending || syncing || searching -> TitikMeterTeal
        failed || photoError != null -> Color(0xFFB42318)
        ready -> Color(0xFF16804A)
        else -> TitikMeterMuted
    }
    Surface(color = Color.White, shadowElevation = 4.dp) {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp)) {
                if (failed || (ready && !syncing && !searching && photoError == null)) {
                    Icon(
                        if (failed) Icons.Outlined.ErrorOutline else Icons.Outlined.CheckCircle,
                        contentDescription = null, tint = statusColor, modifier = Modifier.size(18.dp)
                    )
                }
                Text(status, color = statusColor, fontSize = 12.sp, modifier = Modifier.weight(1f))
            }
            Button(
                onClick = onSend,
                enabled = ready && !syncing && !searching,
                modifier = Modifier.fillMaxWidth().height(48.dp),
                shape = RoundedCornerShape(8.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = TitikMeterTeal,
                    disabledContainerColor = if (sending) TitikMeterTeal else TitikMeterLine,
                    disabledContentColor = if (sending) Color.White else TitikMeterMuted
                )
            ) {
                if (sending) CircularProgressIndicator(Modifier.size(18.dp), color = Color.White, strokeWidth = 2.dp)
                else Icon(Icons.AutoMirrored.Outlined.Send, contentDescription = null, modifier = Modifier.size(19.dp))
                Spacer(Modifier.width(8.dp))
                Text(
                    when {
                        sending -> "Mengirim..."
                        failed -> "Kirim ulang"
                        else -> "Kirim"
                    },
                    fontSize = 14.sp,
                    fontWeight = FontWeight.Bold
                )
            }
        }
    }
}

@Composable
private fun TitikMeterPhotoAction(
    title: String,
    bitmap: androidx.compose.ui.graphics.ImageBitmap?,
    enabled: Boolean,
    buttonText: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    Card(
        modifier = modifier,
        shape = RoundedCornerShape(10.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        border = androidx.compose.foundation.BorderStroke(1.dp, TitikMeterLine)
    ) {
        Column(
            Modifier.fillMaxWidth().padding(10.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            if (bitmap == null) {
                Box(
                    Modifier.size(76.dp).background(Color(0xFFE8F8FB), RoundedCornerShape(8.dp)),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(Icons.Outlined.CameraAlt, contentDescription = null, tint = TitikMeterAccent)
                }
            } else {
                TitikMeterPhoto(bitmap, title)
            }
            Text(title, color = TitikMeterText, fontSize = 11.sp, fontWeight = FontWeight.Bold)
            OutlinedButton(onClick = onClick, enabled = enabled, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(8.dp)) {
                Icon(Icons.Outlined.CameraAlt, contentDescription = null, modifier = Modifier.size(15.dp))
                Spacer(Modifier.width(5.dp))
                Text(buttonText, fontSize = 10.sp)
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
private fun resolveTitikMeterLocation(
    context: Context,
    onProgress: (Float) -> Unit,
    onResult: (Location?) -> Unit
): () -> Unit {
    if (!hasLocationPermission(context)) {
        onResult(null)
        return {}
    }
    val manager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
    val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
        .filter { runCatching { manager.isProviderEnabled(it) }.getOrDefault(false) }
    if (providers.isEmpty()) {
        onResult(null)
        return {}
    }
    val delivered = AtomicBoolean(false)
    val handler = Handler(Looper.getMainLooper())
    var bestLocation: Location? = null
    lateinit var listener: LocationListener
    lateinit var timeout: Runnable

    fun cleanup() {
        handler.removeCallbacks(timeout)
        runCatching { manager.removeUpdates(listener) }
    }

    fun deliver(location: Location?) {
        if (delivered.compareAndSet(false, true)) {
            cleanup()
            onResult(location)
        }
    }

    fun consider(location: Location) {
        if (delivered.get()) return
        val ageMs = System.currentTimeMillis() - location.time
        if (ageMs !in 0..30_000 || location.accuracy <= 0f) return
        if (bestLocation == null || location.accuracy < bestLocation!!.accuracy) {
            bestLocation = location
            onProgress(location.accuracy)
        }
        if (isMockLocation(location) || location.accuracy < 10f) deliver(location)
    }

    listener = object : LocationListener {
        override fun onLocationChanged(location: Location) = consider(location)
        override fun onProviderDisabled(provider: String) = Unit
        override fun onProviderEnabled(provider: String) = Unit
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
    }
    timeout = Runnable { deliver(bestLocation) }

    providers.forEach { provider ->
        if (delivered.get()) return@forEach
        runCatching {
            manager.requestLocationUpdates(provider, 500L, 0f, listener, Looper.getMainLooper())
            manager.getLastKnownLocation(provider)?.let(::consider)
        }
    }
    if (!delivered.get()) handler.postDelayed(timeout, 20_000)

    return {
        if (delivered.compareAndSet(false, true)) cleanup()
    }
}
