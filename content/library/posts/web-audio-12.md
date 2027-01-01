---
version: 1
id: web-audio-12
slug: web-audio-12
title: 12. 吉他調音器 Part.2
summary: 知道麥克風收到了幾 Hz，離調準吉他還差一步。把頻率換成最接近的音名，再用音分告訴你這個音偏高或偏低多少。
publishedAt: 2018-10-28
status: published
rights: cleared
media: cleared
topics:
  - Web Audio
  - JavaScript
series:
  key: web-audio
  order: 13
  label: "12"
sources:
  - platform: ithome
    sourceId: "10205911"
    url: https://ithelp.ithome.com.tw/articles/10205911
    title: 12. 吉他調音器 Part.2
    publishedAt: 2018-10-28
projectIds:
  - web-audio
demos:
  - name: 麥克風吉他調音器
    url: https://webaudio.garyc.fyi/guitar-tuner-2.0/
    needs:
      - microphone
---

經過演算法的腦力轟炸，剩下的部分就顯得相對簡單了。我們來一鼓作氣完成它！

先複習一下調音器預計要實作的流程

![調音器從聲音推回頻率，再換算半音編號與音名。本篇處理頻率到音名的後半段。](../media/2c43326dcac46a84e0244ee85349cd8787cd1077390b8dd11edd4fbdd0ba4410.png)

昨天解決了最麻煩的 **聲音 -> 頻率** 這一段，接下來的今天就是數學時間啦～

### 從頻率到音高

先複習一下先前製作定音器時，半音轉頻率所用到的算法：

```javascript lineStart=1
getFrequency(semitone) {
  return this.standardA4 * Math.pow(2, (semitone - 69)/12)
},
```

有式子就簡單啦～數字交叉相乘稍微換個位置，並把標準 A4 固定在 440 帶入，就能得到：

```javascript lineStart=1
getSemitone(f) {
  return Math.round(12 * (Math.log(f / 440) / Math.log(2) )) + 69
},
```

> 由於輸入的頻率可能不是準確的音，故需要再套一層 `Math.round()`

到這邊就得到 MIDI 半音編號囉。

接著要取得半音編號的音名，一樣先參考先前音名轉半音的算法：

```javascript lineStart=1
getSemitone(note) {
  const noteList = {
    'C': 0,
    'C#': 1,
    'Db': 1,
    'D': 2,
    'D#': 3,
    'Eb': 3,
    'E': 4,
    'F': 5,
    'F#': 6,
    'Gb': 6,
    'G': 7,
    'G#': 8,
    'Ab': 8,
    'A': 9,
    'A#': 10,
    'Bb': 10,
    'B': 11
  }
  return noteList[note.slice(0,-1)] + 12 * (1 + parseInt(note.slice(-1)))
},
```

比照之前的，建立一個對應關係物件。由於不需要考慮異名同音，可以簡單的用陣列實作。

然後就將半音編號取 12 的餘數，就知道音高囉。

```javascript lineStart=1
getNoteStr() {
  const noteStr = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  return this.semiTone ? noteStr[this.semiTone % 12] : '-'
},
```

到這邊就完成了...嗎？ 還沒結束喔！

既然是調音器，使用者必須知道目前的音，距離相鄰的標準音有多遠才能用啊～

我們可以透過收到的音與半音編號回推的最近標準音，計算出他們的差距。但在半音之間的某個音，要怎麼描述它的距離呢？

### 音分 cent

一個八度音程，我們會將其切成 12 個半音，是樂理內慣用的最小距離單位。但當我們需要描述聲音在半音之間時，我們可以使用音分。

![十二平均律把頻率從一倍到兩倍的八度分為 1,200 音分，半音是 100 音分，全音是 200 音分。](../media/c97cadc1ae36031af9a7329f83c2955c7a2db68b25fd57673560c649a8708f3f.png)

音分其實就是把半音再切成 100 份，刻度越小，越能精準的描述聲音的位置。當然，與半音相同都是對數單位，也能推算出每一音分是 ![二的 1,200 次方根，約為 1.000578。](../media/e9d5c83d0026c3bdeb6a43edae913fc9bdb75da51f2b7fe889187df2ffa0eb5f.png)。

![先用實測頻率除以基準頻率，再取以二為底的對數，乘以 1,200 就是相差的音分數。](../media/a398f7b4cdb474f3b223b0e34e0a7a87e2f8baac7b3eaa9674c3dabb15a53180.png)

知道定義後，就能寫成算式啦。

```javascript lineStart=1
getCentsOffFromPitch(f, note) {
  return Math.floor(1200 * Math.log(f / this.getFrequencyFromSemitone(note)) / Math.log(2))
}
```

### Demo

主要的算式，在上面也已經介紹到了。剩下的是一些顯示的小細節。例如：

```javascript lineStart=1
getCentsOffStr() {
  return this.centsOff < 0
  ? Math.abs(this.centsOff) + ' b'
  : this.centsOff > 0
    ? Math.abs(this.centsOff) + ' #'
    : '-'
}
```

由於收到的音可能比標準音略高或略低，音分計算出來也可能會是正數或負數，在顯示時就需要注意。

其他部分就不贅述了，就直接來看結果吧～

[Live Demo](https://webaudio.garyc.fyi/guitar-tuner-2.0/)

![調音器測得 800 Hz，最接近的音名為 G，旁邊的升號表示比該音高出 34 音分。](../media/1ede937f8c60e19fc389baa4e8b95bfbf11273857586bb7b0f73bf10a1a3b7a9.png)

終於完成啦，歡迎讀者您也實際體驗看喔！

那麼今天就到這邊，大家明天見～

> ### 筆者
>
> ## Gary
>
> 半路出家網站工程師；半生熟的前端加上一點點的後端。
> 喜歡音樂，喜歡學習、分享，也喜歡當個遊戲宅。
>
> 相信一切安排都是最好的路。
