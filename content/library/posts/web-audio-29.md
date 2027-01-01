---
version: 1
id: web-audio-29
slug: web-audio-29
title: 29. Javascript 套件選集 - 總整理
summary: 從樂理查詢、聲音排程到音序機和波形播放器，按想做的功能找回系列後半段的教學與示範。
publishedAt: 2018-11-14
status: published
rights: cleared
media: cleared
topics:
  - Web Audio
  - JavaScript
series:
  key: web-audio
  order: 30
  label: "29"
sources:
  - platform: ithome
    sourceId: "10209824"
    url: https://ithelp.ithome.com.tw/articles/10209824
    title: 29. Javascript 套件選集 - 總整理
    publishedAt: 2018-11-14
projectIds:
  - web-audio
demos: []
---

本旅程的第二部分 - Javascript 套件選集 也結束啦～
同樣的來回顧一下這兩個禮拜我們玩了什麼吧！

[Live Demo](https://webaudio.garyc.fyi/)

![指揮背對讀者舉起指揮棒，面前一整排坐著的管樂手正在吹奏。](../media/bb0a1ab4af325983a45189fe901b6e82912fffe294e5d05408287befffa85fb3.png)

我們一開始認識了 tonel 這個專注在樂理上的套件，tonel 強大的樂理計算能力，是許多套件中重要功能的基石。

- [tonal](https://ithelp.ithome.com.tw/articles/10207147)

接著就遇到了 Tone.js，是個網頁互動音樂的強力框架，把 Web Audio API 繁瑣的設定包裝，並提供簡單靈活易用的 API 接口，讓創作者能減去底層的設定，並專注在揮灑自己的創意之上

- [Tone.js](https://ithelp.ithome.com.tw/articles/10207391)
- [Tone.js - 基本功能](https://ithelp.ithome.com.tw/articles/10207642)
- [Tone.js - 合成器](https://ithelp.ithome.com.tw/articles/10207893)
- [Tone.js - 排程](https://ithelp.ithome.com.tw/articles/10208097)

利用 Tone.js 的排程功能，我們做出了諸多高手前輩都製作過但依然好玩的 [音序機](https://webaudio.garyc.fyi/sequencer/)。

![音序機用五個亮格排成斜線，頂端的橘紅色標記逐格移動，示範如何依序讀取節奏。](../media/44df1340692762fde77681c950649fb0f42c149324a9bc5793e1b834b96eb03e.gif)

- [音序機 Part.1](https://ithelp.ithome.com.tw/articles/10208332)
- [音序機 Part.2](https://ithelp.ithome.com.tw/articles/10208536)
- [音序機 Part.3](https://ithelp.ithome.com.tw/articles/10208727)

隨後又認識了可以隨機生成音樂旋律的 Scribbletune。它包裝了 Tone.js，並提供簡單的節奏設定方式，還可以透過包裝好的方法，快速做到音軌處理。

- [Scribbletune](https://ithelp.ithome.com.tw/articles/10208927)
- [Scribbletune - Clip](https://ithelp.ithome.com.tw/articles/10209133)
- [Scribbletune - 音軌處理](https://ithelp.ithome.com.tw/articles/10209321)

旅程的最後，我們一起認識了兩個視覺化的套件，分別是將音檔的振幅視覺化，並可以取代一般撥放器的 Wavesurfer.js；以及能夠讓整個畫面隨著音樂舞動的 Rythm.js。

![WaveSurfer 把音檔畫成波形，左邊已播放的深紫色區段向右延伸，右邊未播放的部分呈淺紫色。](../media/611eb4db39aef780f54f9e5bcf1f179411982425c0c71d8aa3fcf3505fe68046.gif)

- [Wavesurfer.js](https://ithelp.ithome.com.tw/articles/10209485)
- [Rythm.js](https://ithelp.ithome.com.tw/articles/10209675)

當然除了這些套件外，還有許多實用有趣的套件如下：

- [VexFlow](https://github.com/0xfe/vexflow)：透過其定義的 VexTab 語言，在網頁生成樂譜的套件。
- [Github Audio](https://github.com/debugger22/github-audio)：依據 Github 上的事件如 push、PR、merged 等，生成音樂。
- [Band.js](https://github.com/meenie/band.js)：包裝了 Web Audio API 的 振盪器，讓創造者能快速的做出 8-bit 音樂。

其他的就讓有興趣的讀者自行搜索了。

那麼這一部分到這邊也就結束了，明天就是最後一篇囉！

> ### 筆者
>
> ## Gary
>
> 半路出家網站工程師；半生熟的前端加上一點點的後端。
> 喜歡音樂，喜歡學習、分享，也喜歡當個遊戲宅。
>
> 相信一切安排都是最好的路。
