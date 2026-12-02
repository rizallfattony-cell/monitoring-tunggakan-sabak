package com.sabak.simontok

import android.content.Context
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

internal fun sendReceiptAndRecord(context: Context, username: String, snapshot: ReceiptSnapshot, reprint: Boolean,
    send: (String) -> Unit) {
    ReceiptHistoryStore(context).use { store ->
        if(!reprint) store.stage(username,snapshot)
        val eventId=if(reprint) store.stageReprint(username,snapshot.id) else null
        var delivered=false
        try {
            send(snapshot.text)
            delivered=true
            if(eventId!=null) store.finishReprint(username,eventId,true) else store.sent(username,snapshot)
        } catch(error: Exception) {
            if(!delivered && !reprint) store.failed(username,snapshot.id)
            if(!delivered && eventId!=null) store.finishReprint(username,eventId,false)
            if(delivered) throw IllegalStateException("Struk sudah dikirim, tetapi riwayat belum tersimpan. Jangan buat transaksi baru; periksa Riwayat Cetak.",error)
            throw error
        }
    }
    ReceiptHistorySync.schedule(context)
}

@Composable
internal fun ReceiptHistoryDialog(context: Context, username: String, printer: BluetoothReceiptPrinter,
    printerAddress: String, onDismiss: () -> Unit) {
    ReceiptHistoryContent(context,username,printer,printerAddress,Modifier,false,onDismiss)
}

@Composable
internal fun ReceiptHistoryScreen(context: Context, username: String, printer: BluetoothReceiptPrinter,
    printerAddress: String, modifier: Modifier = Modifier, onBack: () -> Unit) {
    ReceiptHistoryContent(context,username,printer,printerAddress,modifier,true,onBack)
}

@Composable
private fun ReceiptHistoryContent(context: Context, username: String, printer: BluetoothReceiptPrinter,
    printerAddress: String, modifier: Modifier, fullPage: Boolean, onDismiss: () -> Unit) {
    var month by remember { mutableStateOf(receiptMonth()) }
    var query by remember { mutableStateOf("") }
    var pageSize by remember { mutableStateOf(50) }
    var remoteTotal by remember { mutableStateOf(0) }
    var entries by remember { mutableStateOf<List<ReceiptHistoryEntry>>(emptyList()) }
    var message by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var refresh by remember { mutableStateOf(0) }
    var filter by remember { mutableStateOf(ReceiptHistoryFilter.All) }
    var selected by remember { mutableStateOf<Pair<ReceiptHistoryEntry,ReceiptSnapshot>?>(null) }
    val scope=rememberCoroutineScope()
    val clipboard=LocalClipboardManager.current

    suspend fun readLocal() {
        entries=withContext(Dispatchers.IO) { ReceiptHistoryStore(context).use { it.list(username,month,query,pageSize+1) } }
    }
    LaunchedEffect(month,query,refresh) {
        pageSize=50
        readLocal()
        busy=true
        val result=withContext(Dispatchers.IO) { runCatching { ReceiptHistorySync.loadPage(context,username,month,query,0) } }
        result.onSuccess { remoteTotal=it; message="" }.onFailure { message="Offline / server belum siap. Menampilkan riwayat yang tersimpan di HP ini." }
        readLocal()
        busy=false
    }
    val pendingEntries=entries.filter { it.isPendingReceipt() }
    val syncedEntries=entries.filterNot { it.isPendingReceipt() }
    val visibleEntries=when(filter) {
        ReceiptHistoryFilter.All -> entries
        ReceiptHistoryFilter.Synced -> syncedEntries
        ReceiptHistoryFilter.Pending -> pendingEntries
    }.take(pageSize)
    val totalPrinted=maxOf(remoteTotal,entries.size)
    val totalNominal=entries.take(pageSize).sumOf { it.metadata.optDouble("total_amount") }

    fun openEntry(entry: ReceiptHistoryEntry) {
        if(!busy) scope.launch {
            busy=true
            val result=withContext(Dispatchers.IO) { runCatching { ReceiptHistorySync.snapshot(context,username,entry) } }
            result.onSuccess { selected=entry to it }.onFailure { message="Struk belum tersimpan di HP ini. Sambungkan internet untuk mengunduhnya." }
            busy=false
        }
    }
    val historyContent: @Composable () -> Unit = {
        Surface(
            if(fullPage) modifier.fillMaxSize() else Modifier.fillMaxWidth().fillMaxHeight(0.94f).padding(12.dp),
            shape=if(fullPage) RoundedCornerShape(0.dp) else MaterialTheme.shapes.medium,
            color=Color(0xFFF4FAFC)
        ) {
            Column(Modifier.fillMaxSize()) {
                ReceiptHistoryHeader(
                    month=month,
                    totalPrinted=totalPrinted,
                    totalNominal=totalNominal,
                    fullPage=fullPage,
                    busy=busy,
                    onBack=onDismiss,
                    onPreviousMonth={ month=shiftReceiptMonth(month,-1) },
                    onNextMonth={ month=shiftReceiptMonth(month,1) }
                )
                Column(
                    Modifier.fillMaxSize().padding(horizontal=14.dp,vertical=10.dp),
                    verticalArrangement=Arrangement.spacedBy(8.dp)
                ) {
                    OutlinedTextField(
                        value=query,
                        onValueChange={ query=it },
                        placeholder={Text("Cari IDPEL / Nama Pelanggan",fontSize=12.sp)},
                        leadingIcon={Icon(Icons.Outlined.Search,"Cari riwayat",tint=Color(0xFF00A6B4))},
                        singleLine=true,
                        shape=RoundedCornerShape(9.dp),
                        colors=OutlinedTextFieldDefaults.colors(
                            focusedBorderColor=Color(0xFF00A6B4),
                            unfocusedBorderColor=Color(0xFF8CCDD4),
                            focusedContainerColor=Color.White,
                            unfocusedContainerColor=Color.White
                        ),
                        modifier=Modifier.fillMaxWidth().height(54.dp)
                    )
                    if(busy) LinearProgressIndicator(Modifier.fillMaxWidth(),color=Color(0xFF00A6B4))
                    val notice=when {
                        pendingEntries.isNotEmpty() -> "Ada ${pendingEntries.size} riwayat cetak belum tersinkron."
                        message.isNotEmpty() -> message
                        else -> ""
                    }
                    if(notice.isNotEmpty()) {
                        Row(
                            Modifier.fillMaxWidth().background(Color(0xFFFFF5DC),RoundedCornerShape(8.dp)).padding(horizontal=12.dp,vertical=8.dp),
                            verticalAlignment=Alignment.CenterVertically
                        ) {
                            Text(notice,modifier=Modifier.weight(1f),fontSize=11.sp,color=Color(0xFFB45C00))
                            IconButton(onClick={refresh++},enabled=!busy,modifier=Modifier.size(30.dp)) {
                                Icon(Icons.Outlined.Refresh,"Sinkronkan riwayat",tint=Color(0xFFD46B00),modifier=Modifier.size(18.dp))
                            }
                        }
                    }
                    ReceiptFilterBar(
                        selected=filter,
                        allCount=entries.size,
                        syncedCount=syncedEntries.size,
                        pendingCount=pendingEntries.size,
                        onSelect={filter=it}
                    )
                    if(visibleEntries.isEmpty() && !busy) {
                        Box(Modifier.weight(1f).fillMaxWidth(),contentAlignment=Alignment.Center) {
                            Text("Belum ada riwayat pada pilihan ini.",color=Color(0xFF667085),fontSize=13.sp)
                        }
                    } else {
                        LazyColumn(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(10.dp)) {
                            items(visibleEntries,key={it.id}) { entry ->
                                ReceiptHistoryCard(
                                    entry=entry,
                                    onCopyIdpel={clipboard.setText(AnnotatedString(entry.metadata.optString("idpel")))},
                                    onOpen={openEntry(entry)}
                                )
                            }
                            if(entries.size>pageSize || remoteTotal>pageSize) item {
                                TextButton(onClick={ scope.launch {
                                    busy=true
                                    val offset=pageSize
                                    pageSize+=50
                                    withContext(Dispatchers.IO) { runCatching { ReceiptHistorySync.loadPage(context,username,month,query,offset) } }
                                        .onSuccess { remoteTotal=it }.onFailure { message="Menampilkan data lokal. Sinkronisasi belum tersedia." }
                                    readLocal()
                                    busy=false
                                } },enabled=!busy,modifier=Modifier.fillMaxWidth()) { Text("Muat lagi") }
                            }
                        }
                    }
                }
            }
        }
    }
    if(fullPage) historyContent() else Dialog(
        onDismissRequest={ if(!busy) onDismiss() },
        properties=DialogProperties(usePlatformDefaultWidth=false)
    ) { historyContent() }
    selected?.let { (entry,snapshot) ->
        Dialog(onDismissRequest={if(!busy) selected=null},properties=DialogProperties(usePlatformDefaultWidth=false)) {
            Surface(Modifier.fillMaxWidth().fillMaxHeight(0.9f).padding(12.dp),shape=MaterialTheme.shapes.medium,color=Color.White) {
                Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                    Text("Struk Asli",fontWeight=FontWeight.Bold,fontSize=18.sp)
                    Text(snapshot.text,fontFamily=FontFamily.Monospace,fontSize=11.sp,lineHeight=15.sp,
                        modifier=Modifier.weight(1f).verticalScroll(rememberScrollState()))
                    if(entry.uncertain || entry.uncertainReprints>0) Text("Aplikasi tertutup sebelum hasil pengiriman tercatat. Periksa struk terlebih dahulu.",fontSize=12.sp)
                    Button(onClick={ scope.launch {
                        busy=true
                        val result=withContext(Dispatchers.IO) { runCatching {
                            if(entry.uncertain) {
                                ReceiptHistoryStore(context).use { it.sent(username,snapshot) }
                                ReceiptHistorySync.schedule(context)
                            } else if(entry.uncertainReprints>0) {
                                ReceiptHistoryStore(context).use { it.confirmInterruptedReprints(username,snapshot.id) }
                                ReceiptHistorySync.schedule(context)
                            } else sendReceiptAndRecord(context,username,snapshot,true) { printer.print(printerAddress,it) }
                        } }
                        message=result.fold({if(entry.uncertain) "Riwayat dikonfirmasi dan menunggu sinkronisasi." else "Struk asli berhasil dikirim ulang ke printer."},{it.message ?: "Gagal mencetak ulang."})
                        selected=null
                        readLocal()
                        busy=false
                    } },enabled=!busy,modifier=Modifier.fillMaxWidth(),colors=ButtonDefaults.buttonColors(containerColor=Color(0xFF087E8B))) { Text(if(entry.uncertain || entry.uncertainReprints>0) "Konfirmasi Sudah Tercetak" else "Cetak Ulang") }
                    if(entry.uncertain || entry.uncertainReprints>0) TextButton(onClick={ scope.launch {
                        busy=true
                        withContext(Dispatchers.IO) { ReceiptHistoryStore(context).use {
                            if(entry.uncertain) it.failed(username,entry.id) else it.discardInterruptedReprints(username,entry.id)
                        } }
                        selected=null
                        readLocal()
                        message="Cetak yang belum selesai dibatalkan. Tidak dihitung sebagai pendapatan atau cetak ulang."
                        busy=false
                    } },enabled=!busy,modifier=Modifier.fillMaxWidth()) { Text("Tidak Tercetak") }
                    OutlinedButton(onClick={selected=null},enabled=!busy,modifier=Modifier.fillMaxWidth(),colors=ButtonDefaults.outlinedButtonColors(contentColor=Color(0xFF087E8B))) { Text("Tutup") }
                }
            }
        }
    }
}

@Composable
private fun ReceiptHistoryHeader(
    month: String,
    totalPrinted: Int,
    totalNominal: Double,
    fullPage: Boolean,
    busy: Boolean,
    onBack: () -> Unit,
    onPreviousMonth: () -> Unit,
    onNextMonth: () -> Unit
) {
    Column(Modifier.fillMaxWidth().background(Color(0xFF07566A)).padding(horizontal=14.dp,vertical=10.dp)) {
        Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically) {
            IconButton(
                onClick=onBack,
                enabled=!busy,
                modifier=Modifier.size(38.dp).background(Color(0xFF247487),RoundedCornerShape(10.dp))
            ) {
                Icon(
                    if(fullPage) Icons.Outlined.ArrowBack else Icons.Outlined.Close,
                    if(fullPage) "Kembali ke Home" else "Tutup riwayat",
                    tint=Color.White
                )
            }
            Spacer(Modifier.width(9.dp))
            Text("Riwayat Cetak",color=Color.White,fontSize=19.sp,fontWeight=FontWeight.Black,modifier=Modifier.weight(1f))
            Row(
                Modifier.background(Color(0xFF0B4556),RoundedCornerShape(9.dp)).padding(horizontal=2.dp),
                verticalAlignment=Alignment.CenterVertically
            ) {
                IconButton(onClick=onPreviousMonth,enabled=!busy,modifier=Modifier.size(30.dp)) {
                    Icon(Icons.Outlined.ChevronLeft,"Bulan sebelumnya",tint=Color.White,modifier=Modifier.size(18.dp))
                }
                Text(month,color=Color.White,fontSize=11.sp,fontWeight=FontWeight.Black)
                IconButton(onClick=onNextMonth,enabled=!busy,modifier=Modifier.size(30.dp)) {
                    Icon(Icons.Outlined.ChevronRight,"Bulan berikutnya",tint=Color.White,modifier=Modifier.size(18.dp))
                }
            }
        }
        Spacer(Modifier.height(10.dp))
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(10.dp)) {
            ReceiptSummaryCard(
                title="Total Tercetak",
                value="$totalPrinted Struk",
                icon=Icons.Outlined.ReceiptLong,
                modifier=Modifier.weight(1f)
            )
            ReceiptSummaryCard(
                title="Total Nominal",
                value=formatRupiah(totalNominal),
                icon=Icons.Outlined.AccountBalanceWallet,
                modifier=Modifier.weight(1f)
            )
        }
    }
}

@Composable
private fun ReceiptSummaryCard(title: String, value: String, icon: androidx.compose.ui.graphics.vector.ImageVector, modifier: Modifier=Modifier) {
    Card(
        modifier=modifier.height(62.dp),
        shape=RoundedCornerShape(10.dp),
        colors=CardDefaults.cardColors(containerColor=Color.White)
    ) {
        Row(Modifier.fillMaxSize().padding(horizontal=10.dp),verticalAlignment=Alignment.CenterVertically) {
            Box(Modifier.size(34.dp).background(Color(0xFFE4F8FA),RoundedCornerShape(8.dp)),contentAlignment=Alignment.Center) {
                Icon(icon,null,tint=Color(0xFF00A6B4),modifier=Modifier.size(19.dp))
            }
            Spacer(Modifier.width(8.dp))
            Column {
                Text(title,color=Color(0xFF667085),fontSize=9.sp)
                Text(value,color=Color(0xFF0F172A),fontSize=13.sp,fontWeight=FontWeight.Black,maxLines=1)
            }
        }
    }
}

@Composable
private fun ReceiptFilterBar(
    selected: ReceiptHistoryFilter,
    allCount: Int,
    syncedCount: Int,
    pendingCount: Int,
    onSelect: (ReceiptHistoryFilter) -> Unit
) {
    Row(
        Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
        horizontalArrangement=Arrangement.spacedBy(7.dp)
    ) {
        ReceiptFilterChip("Semua ($allCount)",selected==ReceiptHistoryFilter.All) {onSelect(ReceiptHistoryFilter.All)}
        ReceiptFilterChip("Tersinkron ($syncedCount)",selected==ReceiptHistoryFilter.Synced) {onSelect(ReceiptHistoryFilter.Synced)}
        ReceiptFilterChip("Belum Sinkron ($pendingCount)",selected==ReceiptHistoryFilter.Pending) {onSelect(ReceiptHistoryFilter.Pending)}
    }
}

@Composable
private fun ReceiptFilterChip(label: String, selected: Boolean, onClick: () -> Unit) {
    Box(
        Modifier
            .height(34.dp)
            .background(if(selected) Color(0xFF00A6B4) else Color.White,RoundedCornerShape(17.dp))
            .border(1.dp,if(selected) Color(0xFF00A6B4) else Color(0xFFD7E4E8),RoundedCornerShape(17.dp))
            .clickable(onClick=onClick)
            .padding(horizontal=14.dp),
        contentAlignment=Alignment.Center
    ) {
        Text(label,color=if(selected) Color.White else Color(0xFF344054),fontSize=10.sp,fontWeight=FontWeight.Bold)
    }
}

@Composable
private fun ReceiptHistoryCard(entry: ReceiptHistoryEntry, onCopyIdpel: () -> Unit, onOpen: () -> Unit) {
    val idpel=entry.metadata.optString("idpel")
    val customerName=entry.metadata.optString("customer_name").ifBlank { "Pelanggan" }
    val total=entry.metadata.optDouble("total_amount")
    val extra=entry.metadata.optDouble("extra_amount")
    val pending=entry.isPendingReceipt()
    val statusText=when {
        entry.uncertain || entry.uncertainReprints>0 -> "Perlu diperiksa"
        pending -> "Belum sinkron"
        else -> "Tersinkron"
    }
    val accent=if(pending) Color(0xFFE28A00) else Color(0xFF1AA36F)
    Card(
        modifier=Modifier.fillMaxWidth(),
        shape=RoundedCornerShape(10.dp),
        border=BorderStroke(1.dp,if(pending) Color(0xFFF2C16D) else Color(0xFF77D6DE)),
        colors=CardDefaults.cardColors(containerColor=Color.White)
    ) {
        Column(Modifier.padding(12.dp),verticalArrangement=Arrangement.spacedBy(5.dp)) {
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween) {
                Column(Modifier.weight(1f)) {
                    Text("ID PEL",color=Color(0xFF00A6B4),fontSize=9.sp,fontWeight=FontWeight.Black)
                    Row(verticalAlignment=Alignment.CenterVertically) {
                        Text(idpel,color=Color(0xFF0F172A),fontSize=13.sp,fontWeight=FontWeight.Black)
                        IconButton(onClick=onCopyIdpel,modifier=Modifier.size(30.dp)) {
                            Icon(Icons.Outlined.ContentCopy,"Salin IDPEL",tint=Color(0xFF00A6B4),modifier=Modifier.size(16.dp))
                        }
                    }
                }
                Column(horizontalAlignment=Alignment.End) {
                    Text(formatRupiah(total),color=Color(0xFF00A6B4),fontSize=15.sp,fontWeight=FontWeight.Black)
                    Text("Tambahan ${formatRupiah(extra)}",color=Color(0xFF98A2B3),fontSize=9.sp)
                }
            }
            Text(customerName,color=Color(0xFF0F172A),fontSize=14.sp,fontWeight=FontWeight.Black)
            Row(verticalAlignment=Alignment.CenterVertically) {
                Text(receiptDisplayTime(entry.metadata.optString("printed_at")),color=Color(0xFF667085),fontSize=10.sp)
                Spacer(Modifier.width(8.dp))
                Box(Modifier.size(6.dp).background(accent,RoundedCornerShape(50)))
                Spacer(Modifier.width(4.dp))
                Text(statusText,color=accent,fontSize=10.sp,fontWeight=FontWeight.Bold)
            }
            HorizontalDivider(color=Color(0xFFE7EEF1))
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(7.dp),verticalAlignment=Alignment.CenterVertically) {
                Box(
                    Modifier.weight(.85f).height(38.dp).background(Color(0xFFF1F5F9),RoundedCornerShape(8.dp)),
                    contentAlignment=Alignment.Center
                ) {
                    Text("Cetak ulang ${entry.reprintCount} kali",color=Color(0xFF667085),fontSize=9.sp)
                }
                ReceiptHistoryAction("Struk",Icons.Outlined.ReceiptLong,Color(0xFFFFF1DF),Color(0xFFD46B00),onOpen,Modifier.weight(.75f))
                ReceiptHistoryAction("Cetak Ulang",Icons.Outlined.Print,Color(0xFFE5F8FA),Color(0xFF008A98),onOpen,Modifier.weight(1.2f))
            }
        }
    }
}

@Composable
private fun ReceiptHistoryAction(
    label: String,
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    background: Color,
    foreground: Color,
    onClick: () -> Unit,
    modifier: Modifier=Modifier
) {
    Row(
        modifier.height(38.dp).background(background,RoundedCornerShape(8.dp)).clickable(onClick=onClick).padding(horizontal=7.dp),
        horizontalArrangement=Arrangement.Center,
        verticalAlignment=Alignment.CenterVertically
    ) {
        Icon(icon,null,tint=foreground,modifier=Modifier.size(15.dp))
        Spacer(Modifier.width(4.dp))
        Text(label,color=foreground,fontSize=9.sp,fontWeight=FontWeight.Black,maxLines=1)
    }
}

private fun ReceiptHistoryEntry.isPendingReceipt(): Boolean = !synced || uncertain || uncertainReprints>0

private enum class ReceiptHistoryFilter { All, Synced, Pending }

internal fun shiftReceiptMonth(month: String, shift: Int): String {
    val calendar=Calendar.getInstance(TimeZone.getTimeZone("Asia/Jakarta"))
    calendar.time=SimpleDateFormat("yyyy-MM-dd",Locale.US).apply { timeZone=calendar.timeZone }.parse("$month-01")!!
    calendar.add(Calendar.MONTH,shift)
    return receiptMonth(calendar.time)
}

internal fun receiptDisplayTime(value: String): String = runCatching {
    val date=SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss",Locale.US).apply { timeZone=TimeZone.getTimeZone("UTC") }.parse(value.take(19))!!
    SimpleDateFormat("dd MMM yyyy HH:mm:ss",Locale("id","ID")).apply { timeZone=TimeZone.getTimeZone("Asia/Jakarta") }.format(date)
}.getOrDefault(value)
