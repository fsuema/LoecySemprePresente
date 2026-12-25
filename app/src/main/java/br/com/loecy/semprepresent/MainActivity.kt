package br.com.loecy.semprepresent

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import java.net.HttpURLConnection
import java.net.URL
import java.io.OutputStreamWriter
import java.util.concurrent.Executors
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.VolumeUp
import androidx.compose.material3.*
import androidx.compose.runtime.*
import org.json.JSONArray
import org.json.JSONObject
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import java.util.Locale

data class ChatMessage(val text: String, val fromUser: Boolean)

class MainActivity : ComponentActivity() {
    private var tts: TextToSpeech? = null
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        tts = TextToSpeech(this) { status ->
            if (status == TextToSpeech.SUCCESS) {
                tts?.language = Locale("pt", "BR")
                tts?.setSpeechRate(0.86f)
                // Ajuste suave para uma voz feminina madura; a voz final depende do mecanismo instalado no Android.
                tts?.setPitch(0.92f)
            }
        }
        setContent { LoecyApp(onSpeak = { speak(it) }) }
    }
    private fun speak(text: String) { tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "loecy_reply") }
    override fun onDestroy() { tts?.stop(); tts?.shutdown(); super.onDestroy() }
}

@Composable
fun LoecyApp(onSpeak: (String) -> Unit) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("loecy_memorial", android.content.Context.MODE_PRIVATE) }
    var input by remember { mutableStateOf("") }
    var listening by remember { mutableStateOf(false) }
    var showMemories by remember { mutableStateOf(false) }
    var memoryInput by remember { mutableStateOf("") }
    var serverUrl by remember { mutableStateOf(prefs.getString("server_url", "") ?: "") }
    var showSettings by remember { mutableStateOf(false) }
    var loading by remember { mutableStateOf(false) }
    val memories = remember { mutableStateListOf<String>().apply { addAll(loadMemories(prefs)) } }
    val messages = remember {
        mutableStateListOf<ChatMessage>().apply {
            addAll(loadMessages(prefs))
            if (isEmpty()) add(ChatMessage("Olá. Este é um espaço de carinho e lembranças da Loecy. Sou uma representação virtual inspirada nas histórias e nos valores que você compartilhar.", false))
        }
    }

    val speechLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val spoken = result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
        if (!spoken.isNullOrBlank()) input = spoken
        listening = false
    }
    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) startSpeech(context, speechLauncher::launch) else listening = false
    }

    val bg = Brush.verticalGradient(listOf(Color(0xFFF7F0FF), Color(0xFFFFF9F2), Color(0xFFF2E9FA)))
    MaterialTheme(colorScheme = lightColorScheme(primary = Color(0xFF7651A6), secondary = Color(0xFFC49A55))) {
        Column(Modifier.fillMaxSize().background(bg).padding(18.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                Surface(shape = CircleShape, color = Color(0xFFE8D9F5), modifier = Modifier.size(52.dp)) {
                    Box(contentAlignment = Alignment.Center) { Icon(Icons.Default.Favorite, null, tint = Color(0xFF8056A8), modifier = Modifier.size(27.dp)) }
                }
                Spacer(Modifier.width(12.dp))
                Column(Modifier.weight(1f)) {
                    Text("LOECY", fontSize = 25.sp, fontWeight = FontWeight.Bold, color = Color(0xFF65458C), letterSpacing = 2.sp)
                    Text("Sempre Presente", color = Color(0xFF9A7AAB), fontSize = 14.sp)
                }
                IconButton(onClick = { showSettings = true }) { Icon(Icons.Default.VolumeUp, contentDescription = "Configurações", tint = Color(0xFF9A7AAB)) }
            }
            Spacer(Modifier.height(12.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { showMemories = true }, modifier = Modifier.weight(1f)) {
                    Icon(Icons.Default.Favorite, contentDescription = null)
                    Spacer(Modifier.width(6.dp)); Text("Lembranças (${memories.size})")
                }
                OutlinedButton(onClick = { showSettings = true }) { Text("Servidor IA") }
            }
            Spacer(Modifier.height(12.dp))
            Card(colors = CardDefaults.cardColors(containerColor = Color(0xFFEDE2F5)), shape = RoundedCornerShape(22.dp), modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(18.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("Um lugar para guardar o amor", fontSize = 18.sp, fontWeight = FontWeight.SemiBold, color = Color(0xFF65458C))
                    Spacer(Modifier.height(5.dp))
                    Text("Converse, registre lembranças e preserve os ensinamentos da Loecy.", color = Color(0xFF725F7E), fontSize = 13.sp)
                    Spacer(Modifier.height(10.dp))
                    Text("♡", fontSize = 38.sp, color = Color(0xFFC49A55))
                    FilledTonalButton(onClick = {
                        onSpeak("Olá, meu filho. Que bom conversar com você. Pode falar com calma, estou aqui para ouvir suas lembranças.")
                    }) {
                        Icon(Icons.Default.VolumeUp, contentDescription = null)
                        Spacer(Modifier.width(8.dp))
                        Text("Ouvir voz de demonstração")
                    }
                    Text("Voz feminina madura, suave e pausada (aproximadamente 67 anos).", fontSize = 11.sp, color = Color(0xFF725F7E))
                }
            }
            Spacer(Modifier.height(14.dp))
            Text(if (loading) "Loecy está preparando uma resposta..." else "Nossa conversa", fontWeight = FontWeight.Bold, color = Color(0xFF65458C), fontSize = 17.sp)
            Spacer(Modifier.height(8.dp))
            LazyColumn(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(messages) { msg ->
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (msg.fromUser) Arrangement.End else Arrangement.Start) {
                        Surface(color = if (msg.fromUser) Color(0xFF7651A6) else Color.White, shape = RoundedCornerShape(18.dp), shadowElevation = 1.dp, modifier = Modifier.widthIn(max = 310.dp)) {
                            Text(msg.text, Modifier.padding(13.dp), color = if (msg.fromUser) Color.White else Color(0xFF51445B), fontSize = 14.sp)
                        }
                    }
                }
            }
            Spacer(Modifier.height(8.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                OutlinedTextField(value = input, onValueChange = { input = it }, modifier = Modifier.weight(1f), placeholder = { Text("Escreva ou fale...") }, shape = RoundedCornerShape(24.dp), maxLines = 3)
                Spacer(Modifier.width(6.dp))
                FilledIconButton(onClick = {
                    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        listening = true; startSpeech(context, speechLauncher::launch)
                    } else { listening = true; permissionLauncher.launch(Manifest.permission.RECORD_AUDIO) }
                }, colors = IconButtonDefaults.filledIconButtonColors(containerColor = Color(0xFFC49A55))) {
                    Icon(Icons.Default.Mic, contentDescription = "Falar", tint = Color.White)
                }
                Spacer(Modifier.width(4.dp))
                FilledIconButton(onClick = {
                    val question = input.trim()
                    if (question.isNotEmpty()) {
                        messages.add(ChatMessage(question, true)); saveMessages(prefs, messages); input = ""
                        if (serverUrl.isBlank()) {
                            val reply = makeMemorialReply(question, memories.toList()) + "\n\nPara ativar a conversa inteligente, configure o endereço do servidor em ‘Servidor IA’."
                            messages.add(ChatMessage(reply, false)); saveMessages(prefs, messages); onSpeak(reply)
                        } else if (!loading) {
                            loading = true
                            val history = messages.dropLast(1).takeLast(12).map { JSONObject().put("role", if (it.fromUser) "user" else "assistant").put("content", it.text) }
                            callLoecyServer(serverUrl, question, memories.toList(), history) { result ->
                                loading = false
                                val reply = result ?: "Não consegui conectar agora. Confira sua internet e o endereço do servidor. Suas lembranças continuam salvas no celular."
                                messages.add(ChatMessage(reply, false)); saveMessages(prefs, messages); onSpeak(reply)
                            }
                        }
                    }
                }) { Icon(Icons.Default.Send, contentDescription = "Enviar") }
            }
            Spacer(Modifier.height(8.dp))
            Text("Esta é uma personagem virtual de homenagem; não é a própria Loecy.", fontSize = 10.sp, color = Color(0xFF927F9D), modifier = Modifier.align(Alignment.CenterHorizontally))
        }
        if (showSettings) {
            AlertDialog(
                onDismissRequest = { showSettings = false },
                title = { Text("Conectar a inteligência artificial") },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("Cole aqui o endereço HTTPS do servidor que será configurado para conversar com a Loecy. A chave da IA fica protegida no servidor, nunca no aplicativo.", fontSize = 13.sp)
                        OutlinedTextField(value = serverUrl, onValueChange = { serverUrl = it }, modifier = Modifier.fillMaxWidth(), label = { Text("Endereço do servidor") }, placeholder = { Text("https://seu-servidor.com") }, singleLine = true)
                        Text("Sem servidor configurado, o aplicativo continua funcionando no modo demonstrativo e mantém suas memórias no aparelho.", fontSize = 11.sp, color = Color.Gray)
                    }
                },
                confirmButton = { TextButton(onClick = { prefs.edit().putString("server_url", serverUrl.trim().trimEnd('/')).apply(); serverUrl = serverUrl.trim().trimEnd('/'); showSettings = false }) { Text("Salvar") } },
                dismissButton = { TextButton(onClick = { showSettings = false }) { Text("Cancelar") } }
            )
        }
        if (showMemories) {
            AlertDialog(
                onDismissRequest = { showMemories = false },
                title = { Text("Lembranças da Loecy") },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Registre histórias, frases e ensinamentos que a família deseja preservar.", fontSize = 13.sp)
                        OutlinedTextField(
                            value = memoryInput,
                            onValueChange = { memoryInput = it },
                            modifier = Modifier.fillMaxWidth(),
                            placeholder = { Text("Ex.: Ela sempre dizia para trabalhar com honestidade...") },
                            minLines = 3
                        )
                        if (memories.isNotEmpty()) {
                            Text("Memórias salvas", fontWeight = FontWeight.SemiBold)
                            memories.forEachIndexed { index, memory ->
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text("• $memory", modifier = Modifier.weight(1f), fontSize = 12.sp)
                                    TextButton(onClick = {
                                        memories.removeAt(index)
                                        saveMemories(prefs, memories)
                                    }) { Text("Excluir") }
                                }
                            }
                        } else {
                            Text("Ainda não há lembranças cadastradas.", color = Color.Gray, fontSize = 12.sp)
                        }
                    }
                },
                confirmButton = {
                    TextButton(onClick = {
                        val value = memoryInput.trim()
                        if (value.isNotEmpty()) {
                            memories.add(value)
                            saveMemories(prefs, memories)
                            memoryInput = ""
                        }
                    }) { Text("Salvar lembrança") }
                },
                dismissButton = { TextButton(onClick = { showMemories = false }) { Text("Fechar") } }
            )
        }
    }
}

private fun startSpeech(context: android.content.Context, launch: (Intent) -> Unit) {
    if (!SpeechRecognizer.isRecognitionAvailable(context)) return
    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
        putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR")
        putExtra(RecognizerIntent.EXTRA_PROMPT, "Fale sua mensagem")
    }
    launch(intent)
}

// Respostas demonstrativas locais. A próxima etapa conectará uma IA real e memórias autorizadas.
private fun loadMessages(prefs: android.content.SharedPreferences): List<ChatMessage> {
    return try {
        val array = JSONArray(prefs.getString("messages", "[]"))
        (0 until array.length()).map { i ->
            val item = array.getJSONObject(i)
            ChatMessage(item.optString("text"), item.optBoolean("fromUser"))
        }
    } catch (_: Exception) { emptyList() }
}

private fun saveMessages(prefs: android.content.SharedPreferences, messages: List<ChatMessage>) {
    val array = JSONArray()
    messages.takeLast(150).forEach { message ->
        array.put(JSONObject().put("text", message.text).put("fromUser", message.fromUser))
    }
    prefs.edit().putString("messages", array.toString()).apply()
}

private fun loadMemories(prefs: android.content.SharedPreferences): List<String> {
    return try {
        val array = JSONArray(prefs.getString("memories", "[]"))
        (0 until array.length()).map { array.getString(it) }
    } catch (_: Exception) { emptyList() }
}

private fun saveMemories(prefs: android.content.SharedPreferences, memories: List<String>) {
    val array = JSONArray()
    memories.forEach { array.put(it) }
    prefs.edit().putString("memories", array.toString()).apply()
}

private val loecyExecutor = Executors.newSingleThreadExecutor()

private fun callLoecyServer(
    baseUrl: String,
    message: String,
    memories: List<String>,
    history: List<JSONObject>,
    onResult: (String?) -> Unit
) {
    loecyExecutor.execute {
        var answer: String? = null
        try {
            val connection = (URL(baseUrl.trimEnd('/') + "/chat").openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 20000
                readTimeout = 45000
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
            }
            val payload = JSONObject().put("message", message).put("memories", JSONArray(memories)).put("history", JSONArray(history))
            OutputStreamWriter(connection.outputStream, Charsets.UTF_8).use { it.write(payload.toString()) }
            if (connection.responseCode in 200..299) {
                val response = connection.inputStream.bufferedReader().use { it.readText() }
                answer = JSONObject(response).optString("reply").takeIf { it.isNotBlank() }
            } else {
                connection.errorStream?.close()
            }
            connection.disconnect()
        } catch (_: Exception) { }
        Handler(Looper.getMainLooper()).post { onResult(answer) }
    }
}

private fun makeMemorialReply(question: String, memories: List<String>): String {
    val q = question.lowercase(Locale("pt", "BR"))
    val relatedMemory = memories.lastOrNull { memory ->
        val words = memory.lowercase(Locale("pt", "BR")).split(Regex("\\W+")).filter { it.length > 4 }
        words.any { it in q }
    }
    val memoryPrefix = relatedMemory?.let { "Você registrou esta lembrança da Loecy: \"$it\". Ela pode ajudar a refletir sobre isso. " } ?: ""
    return when {
        listOf("triste", "saudade", "falta", "choro").any { it in q } ->
            memoryPrefix + "A saudade pode apertar muito. Respire com calma e, se puder, converse com alguém querido. Guarde com carinho as lembranças e os ensinamentos que ela deixou."
        listOf("trabalho", "negócio", "dinheiro", "abrir").any { it in q } ->
            memoryPrefix + "Vamos pensar com calma? Faça seus planos com responsabilidade, veja os custos e dê um passo de cada vez. A dedicação e o cuidado com você também são importantes."
        listOf("filha", "filho", "família", "davi").any { it in q } ->
            memoryPrefix + "A família e o cuidado uns com os outros são muito importantes. Demonstre seu carinho, escute e esteja presente nos momentos possíveis."
        else ->
            memoryPrefix + "Obrigado por dividir isso comigo. Vamos pensar com carinho e sem pressa. O que você aprendeu com a Loecy pode ajudar a iluminar suas escolhas de hoje."
    }
}
