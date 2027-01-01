---
version: 1
id: closures
slug: closures
title: 你一直在用，但從沒搞懂的閉包
summary: 外層函式都跑完了，內層函式為什麼還記得它的變數？從加法、圖片預載到計時器，看看哪些值被留了下來。
publishedAt: 2019-05-25
status: published
rights: cleared
media: cleared
topics:
  - JavaScript
  - Closure
  - Execution Context
  - Hoisting
  - Front End Development
sources:
  - platform: medium
    sourceId: e6b39b4a5ade
    url: https://medium.com/p/e6b39b4a5ade
    title: 你一直在用，但從沒搞懂的閉包
    publishedAt: 2019-05-25
    timestamp: 2019-05-25T07:21:02.963Z
projectIds: []
demos: []
---

![深藍底上的 Closure 字樣，層層包覆的括號裡保留著一個橘色變數。](../media/0442d9d2d39e570cab241a9cb38392ba28facdf0ec89254978e94828102b9bd4.png)

Javascript 是個有趣的語言，擁有幾個獨特的特性；這篇我們就來聊聊實務中非常常見，但又總是讓人搞不太懂的 **閉包（Closure）**

## 範例

直接程式碼出發吧，首先考慮下面這段簡單的程式碼：

```
function add(num) {
  function func(x = 0) {
    return num + x
  }
  return func
}
```

```
let addFive = add(5)
console.log(addFive(8)) // 13
```

上例中，如果只看 `add` 回傳的 `func` 函式，會發現其自身並不存在 `num` 這個變數，而是找到了外層 `add` 函式中的傳入的參數 `num`；雖然 `add` 函式已經執行完成，但內部的 `num` 變數卻因為還有被 `func` 呼叫，沒有跟著函式使用完畢而消失。

再看一個實際應用的例子：

```
loadPicture() {
  let count = this.pageContent.length
  const load = (target, resolve) => {
    const counter = () => (--count ? count : resolve())
    let img = new Image()
    img.onload = counter
    img.onerror = counter
    img.src = target.url
  }
  return new Promise(resolve => {
    if (!count) return resolve()
    this.pageContent.forEach(target => load(target, resolve))
  })
}
```

這段程式碼目前工作中，處理預載圖片的部分程式碼；其中也使用了閉包：

-   一開始建立的 `count` 變數，在 `new Promise()` 中的匿名函式，及 `counter` 函式中被直接呼叫。
-   `load` 函式接收了最後回傳的 `new Promise()` 中匿名函式的 `resolve`，並在 `counter` 中直接呼叫，在圖片的 `onload`或 `onerror` 時觸發。

即使函式已經執行結束，其內部的變數卻並未跟著消除，還能繼續被呼叫；這種能將外層變數「包」在內層暫存、使用的方式，就是所謂的「閉包」。

知道閉包是什麼了，那麼閉包是如何發生的呢？那就要聊到所謂的 **執行環境** 了。

## 執行環境

執行環境（Execution Context，EC） 指的是 Javascript 底層在程式準備執行時，所建立的一個物件，主要是儲存了：

-   內部的變數（Variable Object，VO；這也就是 **Hoisting** 發生的原因！）
-   外部環境（也就是 **作用域鏈，Scope Chain**）
-   這個環境的 `this` 值。

![執行環境保存 this、外層環境的參照，以及變數 a 和函式 b 的綁定。](../media/06bbf681169e9fc69c7363bdc8cb6f5cbb78b40035235b548a1995c675ab8c02.png)

例如下面的例子：

```
var a = 0
```

```
function b() {
  var a = 10
  function c() {
    console.log(a)
  }
  c()
}
```

```
b() // 10
```

執行時，可以沿著作用域鏈找出 `a` 的值。

![函式 c 先在 b 找到 a 等於 10，因此不會讀到全域的 0。](../media/bfeb86ea641e3d4e3f5478ccadc9a67989cd621b67fc62c3cf23cb904c49c63e.png)

依序會進行以下步驟：

-   建立 `Global EC` ，預留了變數 `a` 的空間，及函式 `b` 的作用域鏈
-   變數 a 賦值 a = 0，接著呼叫函式 b()
-   準備函式 `b`，建立 `function b() EC`，預留了區域變數 `a` 的空間，及函式 `c` 的作用域鏈
-   執行 `b()`，區域變數 `a` 賦值 `a = 10`，接著呼叫函式 `c()`
-   準備函式 `c`，建立 `function c() EC`，並依照作用域鏈找到 `function b() EC` 中的區域變數 `a`
-   執行 `c()`，呼叫 `console.log(a)`；印出 10
-   `c()` 執行結束，消除 `function c() EC`
-   `b()` 執行結束，消除 `function b() EC`
-   程式執行結束

依照呼叫的順序，依序建立 EC，並在執行完成時將 EC 消除，釋放記憶體空間。

那麼 **閉包** 發生時，EC 會有什麼改變呢？

稍微修改一下剛剛的例子，讓函式 `b` 改成回傳函式 `c`：

```
var a = 0
```

```
function b() {
  var a = 10
  function c() {
    console.log(a)
  }
  return c
}
```

```
var func = b()
console.log(a) // 0
func() // 10
```

![虛線框裡是 b 留下的環境。全域的 func 指向 c，仍可讀取 a 等於 10。](../media/0a7221d5889fdd62a51d1bfb5bc3c9f3ce0c9b527b3e72e127aa2c67e2ce17ff.png)

-   建立 `Global EC`，預留了變數 `a`、`func` 的空間，及函式 `b` 的作用域鏈
-   執行 `Global EC`，變數 `a` 賦值 `a = 0`，呼叫函式 `b()`
-   準備函式 `b`，建立 `function b()` EC，預留了區域變數 `a` 的空間，及函式 `c` 的作用域鏈
-   執行 `b()`，區域變數 `a` 賦值 `a = 10`，回傳函式 `c`
-   函式 `b` 執行結束，消除 `function b() EC`

_\-- 執行到這時，_`_function b() EC_` _內的_ `_a_` _被回傳的函數 c 閉包了！ --_

-   變數 `func` 賦值成函式 `b()` 的執行結果 - 函式 `c`
-   執行 `console.log(a)`，印出 `Global EC` 中的 `a`: 0；接著呼叫 `func()`
-   準備函式 `c`，建立 `function c() EC`，並依照作用域鏈找到 `function b() EC` 中的區域變數 `a`
-   執行 `func()`，執行 `console.log(a)`；印出 10
-   `func()` 執行結束，消除 `function c() EC`
-   程式執行結束

由於閉包，在 `b()` 執行結束時，其中的區域變數 `a` 並未跟著 EC 一起消失，而是留給了 `function c() EC` 的參照使用，直到參照消失，其佔用的記憶體才會跟著一起釋放。因此在使用閉包時需要注意，冗餘的閉包只會造成記憶體的負擔！

### 透過 let, function, catch 建立新的 EC

最後來看一個經典的面試題：

> _間隔一秒，依序印出數字 1~5_

```
for(var i = 1; i <= 5; i++) {
  setTimeout(function() {
    console.log(i)
  }, 1000 * i)
}
// 間隔一秒印出五次 6
```

程式並未如預期的依序印出 `1 ~ 5`，而是五個 `6`，為什麼會這樣呢？

由於透過 `var` 宣告的變數 `i`，不會產生新的執行環境，`i` 就被閉包到 `setTimeout` 中的匿名函式，並停在迴圈結束的狀態 `i = 6`，所以印了五次 `6`。

修改方式也很簡單，只要建立新的 `function`將 i 當下的值留下來就可以囉：

```
for(var i = 1; i <= 5; i++) {
  setTimeout(function(i) {
    console.log(i)
  }, 1000 * i, i)
}
```

或是透過 IIFE：

```
for(var i = 1; i <= 5; i++) {
  (function(i) {
    setTimeout(function() {
      console.log(i)
    }, 1000 * i)
  })(i)
}
// 間隔一秒依序印出 1, 2, 3, 4, 5
```

ES6 後更是只要將 `var` 換成 `let` 就輕鬆解決啦：

```
for(let i = 1; i <= 5; i++) {
  setTimeout(function() {
    console.log(i)
  }, 1000 * i)
}
// 間隔一秒依序印出 1, 2, 3, 4, 5
```

還有一種比較玄妙的用法，透過`catch`建立新的 EC：

```
for(var i = 1; i <= 5; i++) {
  try {
    throw i
  } catch (i) {
    setTimeout(function() {
      console.log(i)
    }, 1000 * i)
  }
}
// 間隔一秒依序印出 1, 2, 3, 4, 5
```

聽說在 ES6 之前，有一些套件是透過這樣的方式建立 EC 的，但現在可千萬別這樣用啊 XD

## 總結

閉包是 Javascript 最有趣的特性之一，直接牽扯到了底層 EC 的建立與釋放。我們從閉包出發，透過幾個範例稍稍了解了 EC 的概念；未來如果遇到像是 Hoisting、`this` 的指向...等同樣會令人稍感困惑的 Javascript 特性，回想一下今天對 EC 的認識，也會讓它們變得沒那麼難懂喔！

以上就是這次的 Closure 介紹，如果看完有任何感想，歡迎你在下面留言回應；如果文中有不清楚或錯誤的地方，也都歡迎你不吝給予回應指教，一起教學相長吧！

[Gary 的 LikeCoin](https://like.co/gary_chu)
