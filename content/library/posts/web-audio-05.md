---
version: 1
id: web-audio-05
slug: web-audio-05
title: 05. 吉他定音器 - Part.2
summary: 把頻率換算接上操作介面，移動滑桿調整基準音，切換標準調弦、Drop D 或開放調弦，逐弦聽聽差在哪裡。
publishedAt: 2018-10-21
status: published
rights: cleared
media: cleared
topics:
  - Web Audio
  - JavaScript
series:
  key: web-audio
  order: 6
  label: "05"
sources:
  - platform: ithome
    sourceId: "10203618"
    url: https://ithelp.ithome.com.tw/articles/10203618
    title: 05. 吉他定音器 - Part.2
    publishedAt: 2018-10-21
projectIds:
  - web-audio
demos:
  - name: 吉他定音器
    url: https://webaudio.garyc.fyi/guitar-tuner/
    needs: []
---

接著，今天就來把定音器完成吧！

依照昨天立定的計畫：

==練習做出 **可調整基準音** + **可設定調弦法** + **分別撥放單弦聲音** 的吉他定音器。==

開始依序完成吧！

### 基準音

昨天的計算頻率過程中，有一個名為 `standardA4` 的參數，是要用來當成 A4 音高的頻率，也是計算其他音高的基準點。

首先先簡單作出一個調整頻率的 UI 介面：

```html lineStart=9
<div class="item">
  <label for="standardA4">A4 : <span>{{standardA4}}</span> </label>
  <input type="range" min="430" max="450" step="1" id="standardA4Range" v-model="standardA4" @input="changeConfigHandler">
</div>
```

以及相對應的事件處理函數：

```javascript lineStart=81
changeConfigHandler() {
  this.frequency = this.getFrequency(this.getSemitone(this.note))
  this.setNoteConfig()
},
```

這樣就完成了基準音參數化囉。接下來，我們還需要一個切換調弦法的功能。

### 吉他常見調弦法

除了昨天有提到的標準調弦外，吉他常見的調弦法還有如下：

- Drop D（第六弦降全音）
- Open E（空弦音為 E 和弦）
- Open D（空弦音為 D 和弦）

那就先把這些調弦法整理成音高吧：

```javascript lineStart=126
const noteNameArr = {
  standard: ['E2', 'A2', 'D3', 'G3', 'B3', 'E4'],
  '1-step-down': ['D2', 'G2', 'C3', 'F3', 'A3', 'D4'],
  'drop-d': ['D2', 'A2', 'D3', 'G3', 'B3', 'E4'],
  'open-e': ['E2', 'B2', 'E3', 'G#3', 'B3', 'E4'],
  'open-d': ['D2', 'A2', 'D3', 'F#3', 'A3', 'D4']
}
```

接著，切出簡單的控制介面，例如調弦法：

```html lineStart=13
<div class="item">
  <label for="tuning">調弦法 : <span></span></label>
  <select id="tuning" v-model="tuning" @change="changeTuningHandler">
    <option value='standard' selected>標準</option>
    <option value='1-step-down'>降全音</option>
    <option value='drop-d'>Drop D</option>
    <option value='open-e'>Open E</option>
    <option value='open-d'>Open D</option>
  </select>
</div>
```

音符按鈕：

```html lineStart=29
<div id="notes">
  <div class="note" v-for="n in noteArr" :key="n"
      @click="changeNoteHandler(n)">
    {{n}}
  </div>
</div>
```

以及相對應的事件處理函式：

```javascript lineStart=76
changeNoteHandler(note) {
  this.note = note
  this.frequency = this.getFrequency(this.getSemitone(note))
  this.setNoteConfig()
},
```

就這樣，第一個小範例完成啦～

![定音器以 A4 等於 440 Hz 為基準，選取 Open E 調弦。六個弦音從 E2 排到 E4，目前選中 E2。](../media/0020977aac7e476849393b0261c9287d85750d80717c06a3c3f911220063d284.png)

[Live Demo](https://webaudio.garyc.fyi/guitar-tuner/)

雖然只是簡單的吉他定音器，不過藉由這樣子的實作來熟悉新技術，多少還是富有樂趣及成就感的吧？那麼先到這邊，明天就繼續介紹其它 Web Audio API 的其他功能囉～

> ### 筆者
>
> ## Gary
>
> 半路出家網站工程師；半生熟的前端加上一點點的後端。
> 喜歡音樂，喜歡學習、分享，也喜歡當個遊戲宅。
>
> 相信一切安排都是最好的路。
