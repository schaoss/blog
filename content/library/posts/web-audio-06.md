---
version: 1
id: web-audio-06
slug: web-audio-06
title: 06. Web Audio API - 立體音效
summary: 戴上耳機，拖動一條滑桿，讓同一個音從左耳移到右耳。用 StereoPannerNode 試試兩聲道能做出什麼效果。
publishedAt: 2018-10-22
status: published
rights: cleared
media: cleared
topics:
  - Web Audio
  - JavaScript
series:
  key: web-audio
  order: 7
  label: "06"
sources:
  - platform: ithome
    sourceId: "10204012"
    url: https://ithelp.ithome.com.tw/articles/10204012
    title: 06. Web Audio API - 立體音效
    publishedAt: 2018-10-22
projectIds:
  - web-audio
demos:
  - name: 左右聲道
    url: https://webaudio.garyc.fyi/stereo-panner-node/
    needs:
      - headphones
---

今天要來介紹 Web Audio API 裡的 StereoPannerNode。由於是立體音效，內文中的範例及程式 Demo，都建議佩戴耳機聆聽，效果比較好喔！

### 立體音效

為什麼當我們聽到聲音時，能夠知道聲音的來向呢？因為音源到兩耳的距離不同，收到的音量、頻率不同，大腦就能夠藉由這些微小的差異，推測出聲音的來向了；反過來說，我們也可以利用刻意製造出的這些不同，讓聲音聽起來有立體沉浸感。

這邊提供一個環繞音效測試影片的範例：

[![前往 YouTube 觀看環繞音效測試影片，縮圖顯示 Dolby TrueHD 標誌。](../media/8a149ff94bc0d33e2811b56aea434d822cd5cac43caf77c2ec589651a16fdf96.jpg)](https://www.youtube.com/watch?v=PvnlpPWAcZc)

那麼，在 Web Audio API 中，要如何製作這樣的效果呢？

### 雙聲道效果：StereoPannerNode

StereoPannerNode 是個功能相對簡單的節點，只有一個參數 `pan`，用來調整左右聲道音量平衡。
就直接來用用看吧。

跟其他的 AudioNode 一樣，先建立一個 stereoPanner 實體：

```javascript lineStart=52
const stereoPanner = audioCtx.createStereoPanner() // 雙聲道節點
```

透過 `connect` 方法與其他節點連接：

```javascript lineStart=102
this.oscillator.connect(this.gainNode)
this.gainNode.connect(this.stereoPanner)
```

```javascript lineStart=86
play() {
  this.stereoPanner.connect(this.audioCtx.destination)
},
stop() {
  this.stereoPanner.disconnect(this.audioCtx.destination)
},
```

然後，刻一個控制數值的介面，並在改變數值時，將數值設定回節點上：

```html lineStart=1
<div class="audio-note">
  <h3><span>雙聲道節點</span></h3>
  <div class="item">
    <label for="pan">pan : <span>{{pan}}</span> </label>
    <input type="range" min="-1" max="1" step="0.01" id="pan" v-model="pan" @input="changeHandler">
  </div>
</div>
```

```javascript lineStart=97
this.stereoPanner.pan.value = this.pan
```

可以來試驗雙聲道效果囉～

[Live Demo](https://webaudio.garyc.fyi/stereo-panner-node/)

![雙聲道測試頁以 440 Hz 正弦波示範，pan 滑桿停在負 0.36，聲音偏向左側。](../media/ccb13f98bc97a3a3764a06897aa62b4108643bea44ec7878f2b40b0b00a75dfa.png)

有了左右聲道的調整，就可以做出一些好玩的東西了吧？但現實中，聲音並不是只有單方向的移動，只有這樣的設定，應用上也很受侷限。那麼我們還需要另一個節點來做到更多事情。

### 3D 空間音源計算：PannerNode

PannerNode 的參數就多得多了，可以設定音源位置、指向、移動速度、最大傳遞距離、衰減演算法等等，可以參考 **[這裡](https://webaudio.github.io/web-audio-api/#PannerNode)**

既然可以指定音源的座標，那聆聽者的座標也就變成必備資訊了；可以透過 `context.listener` 來取得 AudioListener，進而設定位置、移動方向、速度等資訊。

今天先這樣，明天我們來玩玩看比較複雜的 PannerNode 及 AudioListener 吧～

> ### 筆者
>
> ## Gary
>
> 半路出家網站工程師；半生熟的前端加上一點點的後端。
> 喜歡音樂，喜歡學習、分享，也喜歡當個遊戲宅。
>
> 相信一切安排都是最好的路。
