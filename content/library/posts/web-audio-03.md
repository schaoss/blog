---
version: 1
id: web-audio-03
slug: web-audio-03
title: 03. Web Audio API - 節點關係
summary: 三個音源能共用一個效果器嗎？沿著 AudioContext 裡的訊號流向讀懂節點，動手把濾波器接進昨天的振盪器。
publishedAt: 2018-10-19
status: published
rights: cleared
media: cleared
topics:
  - Web Audio
  - JavaScript
series:
  key: web-audio
  order: 4
  label: "03"
sources:
  - platform: ithome
    sourceId: "10203026"
    url: https://ithelp.ithome.com.tw/articles/10203026
    title: 03. Web Audio API - 節點關係
    publishedAt: 2018-10-19
projectIds:
  - web-audio
demos:
  - name: 振盪器與濾波器
    url: https://webaudio.garyc.fyi/web-audio-api/
    needs: []
---

經過昨天的簡易小範例，應該對於 Web Audio API 大致的使用方法就不陌生了吧？今天就接著來介紹 Web Audio API 的節點關係。

### 節點關係

![在同一個 AudioContext 中，第一個音源直接送入壓縮器，另兩個分別經過增益節點，再與第一路合併壓縮後輸出。](../media/7bc52dc41c827e017af156a7e32f20854eebe57358b9a98e8c29d6a00867a716.png)

如圖所示，在 Web Audio API 的 `AudioContext` 中，我們可以對輸入的 **音源** 做一系列的 **音效處理**，再將結果 **輸出**。其中，`AudioContext` 可以理解成聲音的容器，如同 `canvans` 的 `context` 那般；而音源，可以是由 Web Audio API 自行生成，或是從麥克風收音、播放現成音檔等，全看使用情境來自由設計、運用。

最重要的是，聲音節點 (AudioNode) 可以透過 `connect()` 方法互相連接，這樣的的特性，可以讓設計開發者先設計好各種音效處理節點，再依使用情境套用，輕鬆做到　**模組化** 的音效處理。

可以參考 W3C 規範文件中的較複雜的範例圖：

![三路音源分別經低通濾波、失真與聲像處理，各自分出乾聲和送往殘響器的濕聲，兩路調整增益後合併壓縮輸出。](../media/8cad3d7e66f912049b8d6cb191001e9efe00428cf852f59d90c1152262153785.png)

那麼，今天的練習就來玩玩看音效處理的 **濾波器** 吧～

### Demo

先把昨天 Code 裡用到的資料參數化，並抽出各種方法如：

```javascript lineStart=118
play() {
  this.gainNode.connect(this.audioCtx.destination)
},
stop() {
  this.gainNode.disconnect(this.audioCtx.destination)
},
setNoteConfig() {
  this.waveType = this.waveType
  this.oscillator.frequency.value = this.frequency
  this.oscillator.detune.value = this.detune
  this.gainNode.gain.value = this.volume
},
...
```

宣告濾波器，並加上濾波器需要的參數：

```javascript lineStart=72
const filter = audioCtx.createBiquadFilter() // 濾波器
```

```javascript lineStart=83
filterType: 'allpass', // lowpass, highpass, bandpass, etc
filterF: '350', // 濾波的判斷頻率
filterQ: '1', // 品質參數
filterGain: '0' // 過濾出的頻率的通過音量
```

以及調整節點連接的方式：

> 音源 -> 音量節點 -> 濾波器節點 -> 輸出

```javascript lineStart=133
this.oscillator.connect(this.gainNode)
this.gainNode.connect(this.filter)
this.filter.connect(this.audioCtx.destination)
```

最後，稍微簡單的切個版，讓畫面不要太誇張醜 XD
![測試頁把音源、增益和濾波器分成三區，示範值為 440 Hz 正弦波、增益 1 和全通濾波器。](../media/0266b92e873a46fc0f0d8d960ad5015419753357003e3126197f8dc257763ea9.jpg)

[Live Demo](https://webaudio.garyc.fyi/web-audio-api/)

以上就是今天的節點關係介紹～

> ### 筆者
>
> ## Gary Chu
>
> 半路出家網站工程師；半生熟的前端加上一點點的後端。
> 喜歡學習、分享、當個遊戲宅。
>
> 相信一切安排都是最好的路。
