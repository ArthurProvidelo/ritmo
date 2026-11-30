<div align="center">

<img src="icons/icon-512.png" width="112" alt="Ícone do Ritmo">

# Ritmo

**App de treino pessoal para iPhone, com sequência, foto do dia e ciclos que se renovam.**

[![Abrir o app](https://img.shields.io/badge/Abrir%20o%20app-5AC8FA?style=for-the-badge&logo=safari&logoColor=black)](https://arthurprovidelo.github.io/ritmo/)
![PWA](https://img.shields.io/badge/PWA-iPhone-000000?style=for-the-badge&logo=apple&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-puro-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black)
![Offline](https://img.shields.io/badge/funciona-offline-2C2C2E?style=for-the-badge)

</div>

---

## 📱 Telas

<div align="center">
<table>
  <tr>
    <td align="center"><img src="docs/hoje.png" width="200" alt="Tela Hoje"><br><sub><b>Hoje</b></sub></td>
    <td align="center"><img src="docs/treino.png" width="200" alt="Treino em andamento"><br><sub><b>Treino + descanso</b></sub></td>
    <td align="center"><img src="docs/foto.png" width="200" alt="Foto do dia"><br><sub><b>Foto do dia</b></sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/calendario.png" width="200" alt="Calendário"><br><sub><b>Calendário</b></sub></td>
    <td align="center"><img src="docs/evolucao.png" width="200" alt="Evolução"><br><sub><b>Evolução</b></sub></td>
    <td align="center"><img src="docs/aviso.png" width="200" alt="Aviso de ciclo"><br><sub><b>Aviso de ciclo</b></sub></td>
  </tr>
</table>
</div>

---

## ✨ O que ele faz

| | Recurso | Como funciona |
|:-:|---|---|
| 🏋️ | **Treino guiado** | Séries com carga e repetições, cronômetro do treino e troca de exercício arrastando pro lado |
| ⏱️ | **Descanso automático** | Marcou a série, o anel de descanso começa. Tem −15s, +15s e Pular, e toca um som no fim |
| 🔄 | **Readaptação** | Nas 4 primeiras semanas, séries e cargas sugeridas se ajustam sozinhas pra voltar sem lesão |
| 📸 | **Foto do dia** | Cada dia sorteia um emoji pra imitar. A foto ganha tempo, séries, sequência e data, estilo GymRats |
| 🗓️ | **Calendário** | Os dias treinados viram miniaturas das fotos. Toque num dia pra ver treino, tempo e cargas |
| 📈 | **Evolução** | Gráfico de carga por exercício, recordes e 8 conquistas pra desbloquear |
| 🔔 | **Avisos de ciclo** | Pop-ups com contagem regressiva: 7, 3 e 1 dia antes do treino novo |
| 🏐 | **Futevôlei** | Sábado e domingo contam pra sequência, com cronômetro de jogo |
| 💾 | **Backup** | Exporta e importa tudo, fotos incluídas |

---

## 🔁 Ciclos de treino

O plano fica em [`treinos.json`](treinos.json), separado do app. Pra renovar o treino, **só esse arquivo muda**: sequência, fotos, cargas e histórico continuam no iPhone.

```mermaid
flowchart LR
    A[Ciclo 1<br/>Readaptação<br/>4 semanas] -->|aviso aos 7, 3 e 1 dia| B[Novo treinos.json<br/>no GitHub]
    B -->|o app atualiza sozinho| C[Ciclo 2]
    C --> D[...]
```

---

## 📲 Instalar no iPhone

1. Abra **[arthurprovidelo.github.io/ritmo](https://arthurprovidelo.github.io/ritmo/)** no **Safari**
2. Toque em **Compartilhar** <kbd>⬆️</kbd>
3. Toque em **Adicionar à Tela de Início**

> [!TIP]
> Use sempre pelo ícone na Tela de Início. É assim que o iOS mantém fotos e histórico salvos com segurança.

---

## 🧱 Estrutura

```
ritmo/
├── index.html            # Estrutura e telas
├── app.js                # Lógica, animações e banco local (IndexedDB)
├── styles.css            # Visual e animações
├── treinos.json          # Ciclos de treino (o único arquivo que muda na renovação)
├── sw.js                 # Service worker: funciona offline
├── manifest.webmanifest  # Instalação como app
└── icons/                # Ícones do app
```

---

## 🛠️ Tecnologias

- **HTML, CSS e JavaScript puro**, sem framework e sem build
- **IndexedDB** pra treinos, fotos e configurações, tudo no próprio aparelho
- **Service Worker** pra abrir sem internet
- **Canvas** pra montar a foto com os dados e pro confete
- **Animações próprias**: abertura, anel de descanso, emoji girando, gráficos que se desenham

> [!NOTE]
> 🔒 **Privacidade:** nenhum dado sai do iPhone. Não tem login, servidor nem rastreamento.

---

<div align="center">

Feito por **[Arthur Providelo](https://github.com/ArthurProvidelo)** com a ajuda do Claude

</div>
