// Variable declarations

// Variáveis globais
let ws;
let sessionId = null;
let authToken = null;
let headsetId = null;
let creds = null;
let dataBuffer = [];
let recording = false;
let eegChart;
const chartLabels = [];
const MAX_POINTS = 50;
//graficos
let barChartInstance = null;
let radarChartInstance = null;
let histogramChartInstance = null;
let scatterChartInstance = null;


// Configurações dos canais EEG
const channels = [
    'af3t', 'af3a', 'af3lb', 'af3hb', 'af3g',
    'pxt', 'pxa', 'pxlb', 'pxhb', 'pxg',
    'pzt', 'pza', 'pzlb', 'pzhb', 'pzg',
    't8t', 't8a', 't8lb', 't8hb', 't8g',
    'af4t', 'af4a', 'af4lb', 'af4hb', 'af4g'
];

// Mapeamento de regiões e seus canais
const regionChannels = {
    frontal: ['af3', 'af4'],
    parietal: ['pz', 'px'],
    temporal: ['t8']
};

// Elementos do DOM
const logEl = document.getElementById("log");

// Configuração das bandas de frequência EEG
const bands = ['t', 'a', 'lb', 'hb', 'g'];


// Funções gerais

// Função para limpar o log
function log(msg) {
    logEl.innerHTML += `> ${msg}<br>`;
}

// Função para carregar as credenciais do arquivo cortex_creds JSON
async function loadCreds() {
    const response = await fetch("cortex_creds.json");
    creds = await response.json();
}

// Função para enviar mensagens via WebSocket
function sendMsg(msg) {
    ws.send(JSON.stringify(msg));
}

// Função para consultar os headsets conectados
function queryHeadsets() {
    sendMsg({
        id: 2,
        jsonrpc: "2.0",
        method: "queryHeadsets"
    });
}

// Função para criar uma nova sessão EEG
function createSession() {
    sendMsg({
        id: 3,
        jsonrpc: "2.0",
        method: "createSession",
        params: {
            cortexToken: authToken,
            headset: headsetId,
            status: "active"
        }
    });
}

// Função para iniciar a assinatura dos dados de EEG
function subscribe() {
    sendMsg({
        id: 4,
        jsonrpc: "2.0",
        method: "subscribe",
        params: {
            cortexToken: authToken,
            session: sessionId,
            streams: ["pow"]
        }
    });
    recording = true;
    document.getElementById("stopBtn").disabled = false;
    document.getElementById("status").textContent = "🔴 Gravando...";
}

// Função de autorização com as credenciais do usuário
function authorize() {
    sendMsg({
        id: 1,
        jsonrpc: "2.0",
        method: "authorize",
        params: {
            clientId: creds.clientId,
            clientSecret: creds.clientSecret,
            license: creds.license,
            debit: creds.debit
        }
    });
}


// Inicia a conexão WebSocket e configura o EEG
async function startEEG() {
    dataBuffer = [];
    chartLabels.length = 0;

    if (eegChart) {
        eegChart.destroy();
        eegChart = null;
    }

    initChart();

    await loadCreds();
    ws = new WebSocket("wss://localhost:6868");

    ws.onopen = () => {
        authorize();
    };

    ws.onerror = err => {
        log("❌ Erro no WebSocket: " + err.message);
    };

    ws.onmessage = msg => {
        const data = JSON.parse(msg.data);

        if (data.id === 1 && data.result?.cortexToken) {
            authToken = data.result.cortexToken;
            log("🔐 Token autorizado");
            log("🔍 Consultando headsets conectados...");
            queryHeadsets();
        }

        if (data.id === 2) {
            if (data.result && data.result.length > 0) {
                headsetId = data.result[0].id;
                log("🎧 Headset encontrado: " + headsetId);
                createSession();
            } else {
                alert("❌ Nenhum headset conectado! Verifique a conexão no Emotiv App.");
                log("⚠️ Nenhum headset encontrado.");
            }
        }

        if (data.id === 3 && data.result?.id) {
            sessionId = data.result.id;
            log("🧠 Sessão criada: " + sessionId);
            subscribe();
        }

        if (data.pow) {
            savePow(data.pow);
        }
    };
}

// Função para salvar os dados de potência EEG
function savePow(pow) {
    if (!recording) return;
    const iteration = dataBuffer.length;
    const waveData = {};
    channels.forEach((ch, idx) => waveData[ch] = pow[idx]);
    waveData.timestamp = new Date().toISOString();
    dataBuffer.push(waveData);
    chartLabels.push(iteration);

    eegChart.data.datasets.forEach((ds, i) => {
        ds.data.push(waveData[channels[i]]);
        if (ds.data.length > MAX_POINTS) ds.data.shift();
    });
    if (chartLabels.length > MAX_POINTS) chartLabels.shift();
    eegChart.update();
}

// Função para parar a gravação EEG
function stopEEG() {
    recording = false;
    document.getElementById("stopBtn").disabled = true;
    document.getElementById("status").textContent = "⏸️ Parado";
    log("🛑 Gravação encerrada.");
}

// Função para baixar os dados coletados como CSV
function downloadCSV() {
    const filename = document.getElementById("filename").value || "eeg_coleta";
    if (dataBuffer.length === 0) {
        alert("Nenhum dado coletado ainda.");
        return;
    }

    const header = Object.keys(dataBuffer[0]);
    const rows = [header.join(",")];
    dataBuffer.forEach(obj => rows.push(header.map(k => obj[k]).join(",")));

    const blob = new Blob([rows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename + ".csv";
    a.click();
}

// GRÁFICOS


// Inicializa o gráfico EEG
// Destrói o gráfico anterior se existir
function initChart() {
    if (eegChart) {
        eegChart.destroy();
    }

    const ctx = document.getElementById('eegChart').getContext('2d');
    eegChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: chartLabels,
            datasets: channels.map((ch, i) => ({
                label: ch.toUpperCase(),
                data: [],
                borderColor: `hsl(${(i * 15) % 360}, 70%, 50%)`,
                fill: false,
                tension: 0.2
            }))
        },
        options: {
            animation: false,
            responsive: true,
            plugins: {
                legend: { display: true },
                title: {
                    display: true,
                    text: 'EEG Data Plot (Tempo Real)'
                }
            },
            scales: {
                x: {
                    title: { display: true, text: 'Iteração' }
                },
                y: {
                    beginAtZero: true,
                    title: { display: true, text: 'Valor (potência)' },
                    suggestedMax: 100
                }
            }
        }
    });
}

// Renderiza o gráfico de barras com a média de cada canal
function renderBarChart() {
    const means = channels.map(ch => {
        const total = dataBuffer.reduce((sum, row) => sum + (row[ch] || 0), 0);
        return total / dataBuffer.length;
    });

    const ctx = document.getElementById('barChart').getContext('2d');

    // Destruir gráfico anterior se existir
    if (barChartInstance) {
        barChartInstance.destroy();
    }

    barChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: channels.map(ch => ch.toUpperCase()),
            datasets: [{
                label: 'Média por Canal',
                data: means,
                backgroundColor: 'rgba(0, 123, 255, 0.5)',
                borderColor: 'rgba(0, 123, 255, 1)',
                borderWidth: 1
            }]
        },
        options: {
            plugins: {
                title: {
                    display: true,
                    text: 'Atividade Média por Canal EEG'
                }
            },
            responsive: true,
            scales: {
                y: {
                    beginAtZero: true
                }
            }
        }
    });
}

// Renderiza o heatmap de atividade EEG
function renderHeatmap() {
    const canvas = document.getElementById('heatmapCanvas');
    const ctx = canvas.getContext('2d');
    const lastRows = dataBuffer.slice(-100);
    const cellWidth = canvas.width / lastRows.length;
    const cellHeight = canvas.height / channels.length;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 🏷️ Título do gráfico
    ctx.font = "18px Arial";
    ctx.fillStyle = "#000";
    ctx.textAlign = "center";
    ctx.fillText("Heatmap de Atividade EEG", canvas.width / 2, 20);

    // Heatmap (ajuste de Y para deixar espaço pro título)
    const offsetY = 30;

    lastRows.forEach((row, colIdx) => {
        channels.forEach((ch, rowIdx) => {
            const val = row[ch];
            const intensity = Math.min(255, Math.floor((val / 20) * 255));
            ctx.fillStyle = `rgb(${intensity}, ${255 - intensity}, 100)`;
            ctx.fillRect(
                colIdx * cellWidth,
                rowIdx * cellHeight + offsetY,
                cellWidth,
                cellHeight
            );
        });
    });

    // Labels canais (ajustados com offsetY)
    ctx.fillStyle = "#000";
    ctx.font = "12px Arial";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    channels.forEach((ch, i) => {
        ctx.fillText(ch.toUpperCase(), 5, i * cellHeight + offsetY + cellHeight / 2);
    });

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.font = "10px Arial";
    lastRows.forEach((_, colIdx) => {
        if (colIdx % 10 === 0) {
            ctx.fillText(colIdx, colIdx * cellWidth + cellWidth / 2, offsetY - 10);
        }
    });

    renderHeatmapLegend();
}

// Renderiza a legenda do heatmap
function renderHeatmapLegend() {
    const canvas = document.getElementById('heatmapLegend');
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);

    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, 'rgb(0,255,100)');
    gradient.addColorStop(1, 'rgb(255,0,100)');

    const gradHeight = height / 2;
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 10, width, gradHeight);

    ctx.strokeStyle = "#000";
    ctx.strokeRect(0, 10, width, gradHeight);

    const markHeight = 10;
    const positions = [0, width * 0.25, width * 0.5, width * 0.75, width];

    ctx.strokeStyle = "#000";
    positions.forEach(pos => {
        ctx.beginPath();
        ctx.moveTo(pos, 10 + gradHeight);
        ctx.lineTo(pos, 10 + gradHeight + markHeight);
        ctx.stroke();
    });

    ctx.fillStyle = "#000";
    ctx.font = "14px Arial";
    ctx.textAlign = "center";

    ctx.fillText("0", positions[0], 10 + gradHeight + markHeight + 15);
    ctx.fillText("5", positions[1], 10 + gradHeight + markHeight + 15);
    ctx.fillText("10", positions[2], 10 + gradHeight + markHeight + 15);
    ctx.fillText("15", positions[3], 10 + gradHeight + markHeight + 15);
    ctx.fillText("20+", positions[4], 10 + gradHeight + markHeight + 15);

    ctx.font = "16px Arial";
    ctx.fillText("Potência ↑", width / 2, 20);
}

// Renderiza o gráfico do PCA (Análise de Componentes Principais)
function renderPCAChart() {
    const vectors = channels.map(ch => dataBuffer.map(row => row[ch] || 0));
    const means = vectors.map(arr => arr.reduce((a, b) => a + b, 0) / arr.length);
    const centered = vectors.map((arr, i) => arr.map(v => v - means[i]));

    const covMatrix = centered.map((xi, i) =>
        centered.map((xj, j) =>
            xi.reduce((sum, val, k) => sum + val * xj[k], 0) / xi.length
        )
    );

    const pc1 = covMatrix.map(row => row.reduce((a, b) => a + b, 0));

    const ctx = document.getElementById("pcaChart").getContext("2d");
    document.getElementById("pcaChart").style.display = "block";
    new Chart(ctx, {
        type: "bar",
        data: {
            labels: channels.map(ch => ch.toUpperCase()),
            datasets: [{
                label: "PCA - Componentes",
                data: pc1,
                backgroundColor: "rgba(100, 149, 237, 0.6)",
                borderColor: "rgba(100, 149, 237, 1)",
                borderWidth: 1
            }]
        },
        options: {
            plugins: { title: { display: true, text: "Componentes Principais (PCA)" } },
            scales: { y: { beginAtZero: true } }
        }
    });
}


// Renderiza o gráfico de radar com os 5 canais com maior atividade média
function renderRadarChart() {
    const means = channels.map(ch => {
        const total = dataBuffer.reduce((sum, row) => sum + (row[ch] || 0), 0);
        return { ch, mean: total / dataBuffer.length };
    });

    const top5 = means.sort((a, b) => b.mean - a.mean).slice(0, 5);

    const ctx = document.getElementById("radarChart").getContext("2d");
    document.getElementById("radarChart").style.display = "block";
    new Chart(ctx, {
        type: 'radar',
        data: {
            labels: top5.map(e => e.ch.toUpperCase()),
            datasets: [{
                label: "Top 5 Atividade Média",
                data: top5.map(e => e.mean),
                fill: true,
                backgroundColor: "rgba(0,123,255,0.2)",
                borderColor: "rgba(0,123,255,1)"
            }]
        },
        options: {
            plugins: { title: { display: true, text: "Radar: Top 5 Canais EEG" } }
        }
    });
}

// Renderiza as estatísticas de média, mínimo e máximo por canal
function renderStatistics() {
    const stats = channels.map(ch => {
        const values = dataBuffer.map(row => row[ch] || 0);
        const mean = values.reduce((a, b) => a + b, 0) / values.length;
        const max = Math.max(...values);
        const min = Math.min(...values);
        return {
            channel: ch.toUpperCase(),
            mean: mean.toFixed(2),
            min: min.toFixed(2),
            max: max.toFixed(2)
        };
    });

    const logDiv = document.getElementById("log");

    let html = `<h3 style="text-align: center;">📊 Estatísticas por Canal</h3>`;
    html += `<table>
    <thead>
      <tr>
        <th>Canal</th>
        <th>Média</th>
        <th>Mínimo</th>
        <th>Máximo</th>
      </tr>
    </thead>
    <tbody>`;

    stats.forEach(stat => {
        html += `<tr>
      <td>${stat.channel}</td>
      <td>${stat.mean}</td>
      <td>${stat.min}</td>
      <td>${stat.max}</td>
    </tr>`;
    });

    html += `</tbody></table>`;

    logDiv.innerHTML = html;  // substitui conteúdo ao invés de adicionar
}

// Renderiza a atividade em gráfico de linhas de todos os canais
function renderLineChart() {
    const canvas = document.getElementById("lineChart");
    canvas.style.display = "block"; // mostrar o gráfico

    const ctx = canvas.getContext("2d");

    // Últimas 100 amostras
    const lastRows = dataBuffer.slice(-100);
    const labels = lastRows.map((_, i) => i + 1); // Eixo X: 1 a 100

    // Criar uma cor diferente por canal
    function getColor(index, total) {
        const hue = Math.floor((index / total) * 360);
        return `hsl(${hue}, 70%, 50%)`;
    }

    const datasets = channels.map((ch, i) => ({
        label: ch.toUpperCase(),
        data: lastRows.map(row => row[ch] || 0),
        fill: false,
        borderColor: getColor(i, channels.length),
        tension: 0.1,
        borderWidth: 1,
        pointRadius: 0
    }));

    new Chart(ctx, {
        type: "line",
        data: {
            labels: labels,
            datasets: datasets
        },
        options: {
            responsive: true,
            animation: false,
            plugins: {
                title: {
                    display: true,
                    text: "Todas as Ondas EEG por Canal",
                    font: { size: 20 }
                },
                legend: {
                    display: true,
                    position: "right",
                    labels: {
                        boxWidth: 15,
                        font: { size: 10 }
                    }
                }
            },
            scales: {
                x: {
                    title: {
                        display: true,
                        text: "Amostras"
                    }
                },
                y: {
                    title: {
                        display: true,
                        text: "Potência"
                    }
                }
            }
        }
    });
}





// Extrai o nome do canal sem o sufixo da banda
function getChannelName(key) {
    for (const band of bands) {
        if (key.endsWith(band)) {
            return key.slice(0, -band.length);
        }
    }
    return null;
}


// Calcula a média de potência por canal e banda
// Agrupa os dados por canal e banda, calcula a média de potência
function calcMeanByChannelAndBand(dataBuffer) {
    const sums = {};
    const counts = {};

    dataBuffer.forEach(row => {
        Object.keys(row).forEach(key => {
            if (key === 'timestamp') return;
            if (!sums[key]) sums[key] = 0;
            if (!counts[key]) counts[key] = 0;
            sums[key] += row[key];
            counts[key] += 1;
        });
    });

    const means = {};
    Object.keys(sums).forEach(key => {
        means[key] = sums[key] / counts[key];
    });

    return means;
}

// Renderiza o gráfico de barras com a média de potência por canal e banda
function renderChartByChannelBand(dataBuffer) {
    const means = calcMeanByChannelAndBand(dataBuffer);

    // Labels e valores para o gráfico
    const labels = Object.keys(means).map(key => {
        const bandSuffix = bands.find(band => key.endsWith(band));
        const channelName = getChannelName(key);
        const bandNameMap = { t: 'Theta', a: 'Alpha', lb: 'Low Beta', hb: 'High Beta', g: 'Gamma' };
        return `${channelName.toUpperCase()} ${bandNameMap[bandSuffix] || bandSuffix}`;
    });

    const data = Object.values(means);

    const ctx = document.getElementById("chartChannelBand").getContext("2d");

    new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Média Potência por Canal e Banda',
                data: data,
                backgroundColor: 'rgba(54, 162, 235, 0.6)'
            }]
        },
        options: {
            responsive: true,
            plugins: {
                legend: { display: false },
                title: {
                    display: true,
                    text: 'Média Potência por Canal e Banda (EEG)'
                }
            },
            scales: {
                x: { ticks: { maxRotation: 90, minRotation: 45 } },
                y: { beginAtZero: true }
            }
        }
    });
}

// Calcula a média de potência por região e banda
function calcMeanByRegionAndBand(dataBuffer) {
    // Estrutura: region -> band -> [valores]
    const values = {};
    Object.keys(regionChannels).forEach(region => {
        values[region] = {};
        bands.forEach(band => {
            values[region][band] = [];
        });
    });

    dataBuffer.forEach(row => {
        Object.keys(row).forEach(key => {
            if (key === 'timestamp') return;

            const bandSuffix = bands.find(band => key.endsWith(band));
            const channelName = getChannelName(key);
            if (!bandSuffix || !channelName) return;

            Object.entries(regionChannels).forEach(([region, chans]) => {
                // Se o canal pertence à região, adiciona valor
                if (chans.some(c => channelName.startsWith(c))) {
                    values[region][bandSuffix].push(row[key]);
                }
            });
        });
    });

    // Calcular média por região e banda
    const means = {};
    Object.entries(values).forEach(([region, bandsMap]) => {
        means[region] = {};
        Object.entries(bandsMap).forEach(([band, arr]) => {
            const sum = arr.reduce((a, b) => a + b, 0);
            means[region][band] = arr.length ? sum / arr.length : 0;
        });
    });

    return means;
}


// Renderiza o gráfico de barras com a média de potência por região e banda
function renderChartByRegionBand(dataBuffer) {
    const means = calcMeanByRegionAndBand(dataBuffer);

    const bandNameMap = { t: 'Theta', a: 'Alpha', lb: 'Low Beta', hb: 'High Beta', g: 'Gamma' };

    // Cada banda será uma dataset, cada região um label
    const labels = Object.keys(means); // regiões
    const datasets = bands.map(band => ({
        label: bandNameMap[band],
        data: labels.map(region => means[region][band] || 0),
        backgroundColor: `hsl(${bands.indexOf(band) * 60}, 70%, 50%)`
    }));

    const ctx = document.getElementById("chartRegionBand").getContext("2d");

    new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels.map(r => r.charAt(0).toUpperCase() + r.slice(1)),
            datasets: datasets
        },
        options: {
            responsive: true,
            plugins: {
                title: { display: true, text: 'Média Potência por Região e Banda' }
            },
            scales: {
                y: { beginAtZero: true }
            },
            // Para barra agrupada lado a lado:
            interaction: {
                mode: 'index',
                intersect: false
            },
            responsive: true,
            maintainAspectRatio: false
        }
    });
}


// Renderiza os gráficos
function renderExtraCharts() {
    if (dataBuffer.length === 0) {
        alert("Nenhum dado para analisar.");
        return;
    }

    // Mostrar os canvases
    document.getElementById('barChart').style.display = 'block';
    document.querySelector('.heatmap-container').style.display = 'flex';  // como no CSS é flex
    document.getElementById('heatmapCanvas').style.display = 'block';
    document.getElementById('heatmapLegend').style.display = 'block';
    renderLineChart();
    renderChartByChannelBand(dataBuffer);
    renderChartByRegionBand(dataBuffer);
    renderBarChart();
    renderHeatmap();
    renderHeatmapLegend();
    renderRadarChart();
    renderStatistics();
    renderBandActivity();
    renderPCAChart();
}