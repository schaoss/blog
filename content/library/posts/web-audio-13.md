---
version: 1
id: web-audio-13
slug: web-audio-13
title: 13. Web Audio API - 處理結點
summary: 如果現成的音效節點都不合用，能不能直接動手改聲音？從讀寫音訊緩衝區開始，看看一個個取樣值和原始波形的關係。
publishedAt: 2018-10-29
status: published
rights: cleared
media: cleared
topics:
  - Web Audio
  - JavaScript
series:
  key: web-audio
  order: 14
  label: "13"
sources:
  - platform: ithome
    sourceId: "10206210"
    url: https://ithelp.ithome.com.tw/articles/10206210
    title: 13. Web Audio API - 處理結點
    publishedAt: 2018-10-29
projectIds:
  - web-audio
demos:
  - name: 即時變聲器
    url: https://webaudio.garyc.fyi/voice-changer/
    needs:
      - microphone
---

不知不覺來到第十三天，在這段時間我們一起認識了許多 Web Audio API 的特色功能，也在過程中做出不少小玩具。如果目前玩過的功能都無法滿足讀者您，那最後這個就是你需要的。

### ScriptProcessor

跟它的名字一樣，就是讓使用者可以透過 Javascript 對音樂訊號做進一步處理的節點。

使用上也很簡單，先來認識它的建構式：

```javascript lineStart=1
const processor = audioCtx.createScriptProcessor(bufferSize, input, ouput)
```

建構式可接受三個參數：

- bufferSize：處理節點內的 Buffer 大小
- input：可輸入的頻道數
- ouput：輸出的頻道數
  建構出來的實例只有一個監聽事件的方法：

```javascript lineStart=1
processor.onaudioprocess = e => {
  const input = e.inputBuffer.getChannelData(0);
  const output = e.outputBuffer.getChannelData(0);
  ...
}
```

在方法內可以從事件拿到輸入及輸出的資料陣列，並可以在 `getChannelData(i)` 內指定要哪一頻道的資料。

![ScriptProcessorNode 觸發 audioprocess 事件後，程式從輸入緩衝區讀取樣本，處理後再寫入輸出緩衝區。](../media/3b524b618996e5c38478db59310ea82095ff5790f814184ae2e6e1ee6da78173.png)

> [MDN ScriptProcessorNode](https://developer.mozilla.org/en-US/docs/Web/API/ScriptProcessorNode)

如上圖，在 ScriptProcessorNode 內，預設不會把 input 倒到 output 去，因此使用時至少需要將陣列資料複製進去，如下例：

```javascript lineStart=1
processor.onaudioprocess = e => {
  const input = e.inputBuffer.getChannelData(0)
  const output = e.outputBuffer.getChannelData(0)

  for (var i = 0; i < input.length; i++) {
    output[i] = input[i]
  }
  this.micOutput = output
}
```

這邊是從 [音源](https://ithelp.ithome.com.tw/articles/10204983) 那篇截出來的範例，筆者還有額外將 output 資料複製到 Vue 的 Data 內，讓畫面上可以同步顯示資料內容。

![選擇麥克風後，Source 頁面依索引列出程式寫入輸出緩衝區的取樣值。](../media/d12e5ed2b32dee9499c750d31c2fec781aff35173ef153ed4d5f36939b9cc414.png)

另外，從 input 取得的是 時域 的資料，需要用 `Float32Array(bufferSize)` 來承接，使用上要特別小心。

到這邊，就可以從 Web Audio API 取回資料接手處理了。但聲音的資料可以做什麼處理呢？

### 聲音的資料

從 Buffer 中收到的資料陣列內，裝的是每一次對聲音取樣所得到的數值（能量高低）。

例如我們對虛線內的某波函數採樣，得到這些紅點。

![虛線框圈出正弦波的一段，沿著曲線的紅點代表各次取樣結果。](../media/da85123c064a80351335be9700903579aa3c69e8378f895c336b2e44a47dee72.png)

但由於採樣的密度可能不夠，且採樣的時間區間通常也不會剛好是週期的倍數，就會造成所謂的 **失真**。

![將取樣點以紅色直線相連，靠近波峰與波谷時，折線與原本平滑的黑色曲線出現落差。](../media/cacd3d5d753a05094791b037d76100c7559e6611e16bc95ad8fc95143ba28e40.png)

也就會造成許多衍生的問題，例如 [訊號洩漏](https://mp.weixin.qq.com/s?__biz=MzI5NTM0MTQwNA==&mid=2247484164&idx=1&sn=fdaf2164306a9ca4166c2aa8713cacc5)；也因此在訊號處理上，處理失真就是重要的一環。

有興趣的讀者，可以參考 [失真](https://zh.wikipedia.org/wiki/%E5%A4%B1%E7%9C%9F)、[窗函數](https://zh.wikipedia.org/wiki/%E7%AA%97%E5%87%BD%E6%95%B0)

> 筆者對訊號處理僅略懂皮毛，歡迎各路大神賜教 Orz

今天就先到這邊，~~因為筆者某個在開直播的同事，一直敲碗說需要變聲器~~，明天我們就來挑戰透過 ScriptProcessorNode 實作變聲器吧～

> ### 筆者
>
> ## Gary
>
> 半路出家網站工程師；半生熟的前端加上一點點的後端。
> 喜歡音樂，喜歡學習、分享，也喜歡當個遊戲宅。
>
> 相信一切安排都是最好的路。
