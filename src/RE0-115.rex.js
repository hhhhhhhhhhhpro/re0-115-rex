var WidgetMetadata = {
  "id": "me.re0.rex115.compat",
  "title": "RE0 网盘原画",
  "version": "0.2.3",
  "author": "RE0-Rex",
  "site": "https://re0.me",
  "requiredVersion": "0.0.6",
  "description": "按大小查看 RE0 候选，在 Rex 内直接读取 115 分享原画。默认读取已解锁或免费资源。",
  "detailCacheDuration": 0,
  "continuousPlay": true,
  "globalParams": [
    {
      "name": "reCookie",
      "title": "RE0 Cookie（必填）",
      "type": "input"
    },
    {
      "name": "panCookie",
      "title": "115 Cookie（必填）",
      "type": "input"
    },
    {
      "name": "sortBy",
      "title": "资源排序依据",
      "type": "enumeration",
      "enumOptions": [
        {
          "title": "文件大小优先（大→小）",
          "value": "size"
        },
        {
          "title": "积分优先（低→高）",
          "value": "points"
        },
        {
          "title": "是否解锁优先（已解锁→免费→收费）",
          "value": "unlocked"
        }
      ]
    },
    {
      "name": "allowPoints",
      "title": "RE0 自动扣积分",
      "type": "enumeration",
      "enumOptions": [
        {
          "title": "关闭",
          "value": "0"
        },
        {
          "title": "开启，首选版本可能扣分",
          "value": "1"
        }
      ]
    }
  ],
  "search": {
    "id": "search",
    "title": "搜索影视",
    "functionName": "search",
    "params": [
      {
        "name": "page",
        "title": "页码",
        "type": "page"
      }
    ],
    "cacheDuration": 0
  },
  "modules": [
    {
      "id": "lookup",
      "type": "video",
      "title": "按片名搜索",
      "functionName": "search",
      "cacheDuration": 0,
      "params": [
        {
          "name": "keyword",
          "title": "片名，可加 S01E02 或 (2014)",
          "type": "input"
        },
        {
          "name": "page",
          "title": "页码",
          "type": "page"
        }
      ]
    },
    {
      "id": "re0Trace",
      "title": "线路状态 0.2.3（离线）",
      "type": "video",
      "functionName": "nativeReport",
      "cacheDuration": 0,
      "params": []
    },
    {
      "id": "lastReleases",
      "title": "最近影片资源列表",
      "type": "video",
      "functionName": "latestResources",
      "cacheDuration": 0,
      "params": [
        {
          "name": "page",
          "title": "页码",
          "type": "page"
        }
      ]
    },
    {
      "id": "loadResource",
      "type": "stream",
      "title": "115 原画",
      "functionName": "loadResource",
      "cacheDuration": 0
    }
  ]
};
function fail(code, message) {
  var e = new Error("[" + code + "] " + message);
  e.code = code;
  e.moduleSafe = true;
  throw e;
}
function check(ok, code, message) {
  if (!ok) fail(code, message);
}
function get(k) {
  var value = Widget.storage.get("r1." + k);
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch (e) {
    fail("STORE", "本地设置损坏，请重新应用设置");
  }
}
function put(k, v) {
  Widget.storage.set("r1." + k, JSON.stringify(v));
}
function removeKey(k) {
  Widget.storage.remove("r1." + k);
}
function clearTemp() {
  Widget.storage
    .keys()
    .filter((k) => k.indexOf("r1.tmp.") === 0)
    .forEach((k) => Widget.storage.remove(k));
}
function cfg() {
  return get("settings") || {};
}
function temp(k, value, c) {
  var key = "tmp." + k;
  if (arguments.length > 1) {
    put(key, { until: Date.now() + 60000 * Number(c.ttl || 30), value: value });
    return value;
  }
  var item = get(key);
  if (item && item.until > Date.now()) return item.value;
  if (item) removeKey(key);
}
function numeric(v, max) {
  var n = Number(v || 0);
  check(Number.isFinite(n) && n >= 0 && n <= max, "CONFIG", "请输入范围内的非负数");
  return n;
}
function sweep() {
  for (var k of Widget.storage.keys()) {
    if (!k.startsWith("r1.tmp.")) continue;
    var item = get(k.slice(3));
    if (!item || item.until <= Date.now()) Widget.storage.remove(k);
  }
}
function configFrom(p) {
  var c = {
    reCookie: "",
    panCookie: "",
    allowPoints: "0",
    sortBy: "size",
    native115: "1",
    paid: "1",
    minRes: 0,
    minRate: 0,
    sort: "rate",
    prefer: "DV HDR 中文字幕 REMUX",
    ttl: 30,
    debug: "0",
  };
  for (var item of WidgetMetadata.globalParams) {
    var fallback = item.value || (item.enumOptions && item.enumOptions[0] ? item.enumOptions[0].value : "");
    c[item.name] = String(
      p[item.name] == null
        ? fallback
        : p[item.name],
    ).trim();
    check(!/[\r\n\x00]/.test(c[item.name]), "CONFIG", "参数不能包含换行");
  }
  if (!["size", "points", "unlocked"].includes(c.sortBy)) c.sortBy = "size";
  c.allowPoints = c.allowPoints === "1" ? "1" : "0";
  return c;
}
function header(h, key) {
  var name = Object.keys(h || {}).find((k) => k.toLowerCase() === key.toLowerCase());
  return name ? String(h[name]) : "";
}
async function http(c, site, opts) {
  check(
    Widget.http && typeof Widget.http.request === "function",
    "ENGINE",
    "Rex 缺少 Widget.http.request，无法发送请求",
  );
  var start = Date.now(),
    method = opts.method || "GET";
  // The native stream callback has a shared time budget. Do not spend it twice on one request.
  const service = site.startsWith("RE0") ? "RE0" : site.startsWith("115") ? "115" : "";
  if (service) checkService(service, c);
  var run = c && c._native;
  if (run) {
    const finalLink = site === "115 分享原画" && start < run.until;
    const remaining = Math.max(finalLink ? 3 : 0, Math.floor((run.until - start) / 1000));
    check(remaining >= 1, "BUDGET", site + " 未开始，详情页等待时间已用完。可重开影片继续查询");
    opts = Object.assign({}, opts, { timeout: Math.min(8, remaining) });
    nativeStep(run, site);
  }
  if (site === "115 分享原画") localPermit("link", 12, "原画取链");
  // Rex can use independent JS contexts with shared storage. Suppress overlapping identical RE0 reads.
  const pendingKey = service === "RE0" && method === "GET" ? "read." + opts.url.slice(RE_ORIGIN.length) : "";
  let ticket;
  if (pendingKey) {
    check(!temp(pendingKey), "WAIT", site + " 已在另一回调中查询，本次未重复发送");
    ticket = start;
    temp(pendingKey, ticket, { ttl: ((opts.timeout || 15) + 1) / 60 });
    check(temp(pendingKey) === ticket, "WAIT", site + " 已有查询，未重复发送");
  }
  let status = 0,
    responseHeaders;
  try {
    var r = await Widget.http.request(
      Object.assign({ timeout: 15, allow_redirects: false, method: method }, opts),
    );
    responseHeaders = r.headers;
    status = Number(r.statusCode);
    if (c.debug === "1") console.log(site, Number(r.statusCode), Date.now() - start);
    if (!(r.statusCode >= 200 && r.statusCode < 300)) throw Error("HTTP " + Number(r.statusCode));
    if (service === "115" && typeof r.data === "string" && challengePage(r.data))
      verificationRequired(service);
    return r;
  } catch (e) {
    if (e?.moduleSafe) throw e;
    var raw = String((e && e.message) || e || "");
    var reason = raw + " " + String((e && e.code) || "") + " " + String((e && e.cause && e.cause.code) || "");
    var code = Number(
      (raw.match(/HTTP(?:\/\d(?:\.\d)?)?\s*[: ]?\s*(\d{3})/i) || [])[1] || e?.statusCode || e?.status || 0,
    );
    status = code;
    if (e && e.code === "REQUEST_GUARD") fail("REQUEST_GUARD", "只读测试阻止了意外请求");
    if (!code && /CERTIFICATE|SSL|TLS|CERT_|-120[0-6]\b|证书/i.test(reason))
      fail("TLS", site + " 无法验证 HTTPS 连接，请检查设备时间与证书");
    if (
      !code &&
      /ENOTFOUND|EAI_AGAIN|cannot find host|could not be found|-1003\b|-1006\b|主机名/i.test(reason)
    )
      fail("DNS", site + " 域名解析失败");
    if (!code && /-1009\b|offline|not connected to the internet|未连接到互联网/i.test(reason))
      fail("OFFLINE", site + " 网络未连接");
    if (service && (code === 429 || code === 403)) {
      const retry = header(responseHeaders || e?.headers, "retry-after").trim();
      const now = Date.now();
      const deadline = /^\d+$/.test(retry) ? now + Number(retry) * 1000 : retry ? Date.parse(retry) : NaN;
      const until = Number.isSafeInteger(deadline) && deadline > now ? deadline : now + 120000;
      recordPause(service, site + (code === 403 ? " HTTP 403 拒绝访问" : " HTTP 429 请求过频"), until);
      const body = r?.data ?? e?.data;
      if (
        typeof body === "string"
          ? challengePage(body)
          : /验证码|安全验证|captcha_required|challenge_required/i.test(body?.message || body?.error || "")
      )
        verificationRequired(service);
      if (code === 429) fail("RATE", site + " HTTP 429，请等待 " + Math.ceil((until - now) / 1000) + " 秒");
    }
    if (code === 429) fail("RATE", site + " 访问过频，请稍后再试");
    if (code === 401) fail("AUTH", site + " 会话失效，请重新登录");
    if (code === 403) fail("DENIED", site + " 拒绝访问，请在官网检查验证或权限");
    if (code >= 300 && code < 400) fail("REDIRECT", site + " 返回重定向，请检查登录状态");
    if (
      run &&
      (code === 408 ||
        code === 504 ||
        (e && e.name === "AbortError") ||
        /timed? ?out|timeout|超时|-1001\b/i.test(reason))
    )
      fail("TIMEOUT", site + " 超时（" + (Date.now() - start) + " ms），未重试");
    if (code) fail("HTTP", site + " HTTP " + code);
    fail(
      (e && e.name === "AbortError") || /timed? ?out|timeout|超时|-1001\b/i.test(reason)
        ? "TIMEOUT"
        : /-1004\b|-1005\b|ECONNRESET|ECONNREFUSED|EPIPE|UND_ERR_SOCKET/i.test(reason)
          ? "CONNECTION"
          : "NETWORK",
      site + " 请求异常" + (method === "POST" ? "，结果未知，未重试" : ""),
    );
  } finally {
    if (pendingKey && temp(pendingKey) === ticket) removeKey("tmp." + pendingKey);
    if (run) run.trace.push(site + " " + (status || "无响应") + " / " + (Date.now() - start) + " ms");
  }
}

/* @noble/hashes 2.0.1
The MIT License (MIT)

Copyright (c) 2022 Paul Miller (https://paulmillr.com)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the “Software”), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
*/
var Rex115Session=(()=>{var L=Object.defineProperty;var K=Object.getOwnPropertyDescriptor;var v=Object.getOwnPropertyNames;var N=Object.prototype.hasOwnProperty;var J=(e,t,n)=>t in e?L(e,t,{enumerable:!0,configurable:!0,writable:!0,value:n}):e[t]=n;var P=(e,t)=>{for(var n in t)L(e,n,{get:t[n],enumerable:!0})},z=(e,t,n,r)=>{if(t&&typeof t=="object"||typeof t=="function")for(let s of v(t))!N.call(e,s)&&s!==n&&L(e,s,{get:()=>t[s],enumerable:!(r=K(t,s))||r.enumerable});return e};var Y=e=>z(L({},"__esModule",{value:!0}),e);var f=(e,t,n)=>J(e,typeof t!="symbol"?t+"":t,n);var nt={};P(nt,{available:()=>tt,derive:()=>et});function q(e){return e instanceof Uint8Array||ArrayBuffer.isView(e)&&e.constructor.name==="Uint8Array"}function m(e,t=""){if(!Number.isSafeInteger(e)||e<0){let n=t&&`"${t}" `;throw new Error(`${n}expected integer >= 0, got ${e}`)}}function p(e,t,n=""){let r=q(e),s=e?.length,o=t!==void 0;if(!r||o&&s!==t){let c=n&&`"${n}" `,i=o?` of length ${t}`:"",x=r?`length=${s}`:`type=${typeof e}`;throw new Error(c+"expected Uint8Array"+i+", got "+x)}return e}function w(e){if(typeof e!="function"||typeof e.create!="function")throw new Error("Hash must wrapped by utils.createHasher");m(e.outputLen),m(e.blockLen)}function H(e,t=!0){if(e.destroyed)throw new Error("Hash instance has been destroyed");if(t&&e.finished)throw new Error("Hash#digest() has already been called")}function k(e,t){p(e,void 0,"digestInto() output");let n=t.outputLen;if(e.length<n)throw new Error('"digestInto() output" expected to be of length >='+n)}function b(...e){for(let t=0;t<e.length;t++)e[t].fill(0)}function E(e){return new DataView(e.buffer,e.byteOffset,e.byteLength)}function u(e,t){return e<<32-t|e>>>t}function T(e,t={}){let n=(s,o)=>e(o).update(s).digest(),r=e(void 0);return n.outputLen=r.outputLen,n.blockLen=r.blockLen,n.create=s=>e(s),Object.assign(n,t),Object.freeze(n)}var V=e=>({oid:Uint8Array.from([6,9,96,134,72,1,101,3,4,2,e])});var B=class{constructor(t,n){f(this,"oHash");f(this,"iHash");f(this,"blockLen");f(this,"outputLen");f(this,"finished",!1);f(this,"destroyed",!1);if(w(t),p(n,void 0,"key"),this.iHash=t.create(),typeof this.iHash.update!="function")throw new Error("Expected instance of class which extends utils.Hash");this.blockLen=this.iHash.blockLen,this.outputLen=this.iHash.outputLen;let r=this.blockLen,s=new Uint8Array(r);s.set(n.length>r?t.create().update(n).digest():n);for(let o=0;o<s.length;o++)s[o]^=54;this.iHash.update(s),this.oHash=t.create();for(let o=0;o<s.length;o++)s[o]^=106;this.oHash.update(s),b(s)}update(t){return H(this),this.iHash.update(t),this}digestInto(t){H(this),p(t,this.outputLen,"output"),this.finished=!0,this.iHash.digestInto(t),this.oHash.update(t),this.oHash.digestInto(t),this.destroy()}digest(){let t=new Uint8Array(this.oHash.outputLen);return this.digestInto(t),t}_cloneInto(t){t||(t=Object.create(Object.getPrototypeOf(this),{}));let{oHash:n,iHash:r,finished:s,destroyed:o,blockLen:c,outputLen:i}=this;return t=t,t.finished=s,t.destroyed=o,t.blockLen=c,t.outputLen=i,t.oHash=n._cloneInto(t.oHash),t.iHash=r._cloneInto(t.iHash),t}clone(){return this._cloneInto()}destroy(){this.destroyed=!0,this.oHash.destroy(),this.iHash.destroy()}},U=(e,t,n)=>new B(e,t).update(n).digest();U.create=(e,t)=>new B(e,t);function Q(e,t,n){return w(e),n===void 0&&(n=new Uint8Array(e.outputLen)),U(e,n,t)}var S=Uint8Array.of(0),O=Uint8Array.of();function X(e,t,n,r=32){w(e),m(r,"length");let s=e.outputLen;if(r>255*s)throw new Error("Length must be <= 255*HashLen");let o=Math.ceil(r/s);n===void 0?n=O:p(n,void 0,"info");let c=new Uint8Array(o*s),i=U.create(e,t),x=i._cloneInto(),h=new Uint8Array(i.outputLen);for(let d=0;d<o;d++)S[0]=d+1,x.update(d===0?O:h).update(n).update(S).digestInto(h),c.set(h,s*d),i._cloneInto(x);return i.destroy(),x.destroy(),b(h,S),c.slice(0,r)}var M=(e,t,n,r,s)=>X(e,Q(e,t,n),r,s);function j(e,t,n){return e&t^~e&n}function W(e,t,n){return e&t^e&n^t&n}var I=class{constructor(t,n,r,s){f(this,"blockLen");f(this,"outputLen");f(this,"padOffset");f(this,"isLE");f(this,"buffer");f(this,"view");f(this,"finished",!1);f(this,"length",0);f(this,"pos",0);f(this,"destroyed",!1);this.blockLen=t,this.outputLen=n,this.padOffset=r,this.isLE=s,this.buffer=new Uint8Array(t),this.view=E(this.buffer)}update(t){H(this),p(t);let{view:n,buffer:r,blockLen:s}=this,o=t.length;for(let c=0;c<o;){let i=Math.min(s-this.pos,o-c);if(i===s){let x=E(t);for(;s<=o-c;c+=s)this.process(x,c);continue}r.set(t.subarray(c,c+i),this.pos),this.pos+=i,c+=i,this.pos===s&&(this.process(n,0),this.pos=0)}return this.length+=t.length,this.roundClean(),this}digestInto(t){H(this),k(t,this),this.finished=!0;let{buffer:n,view:r,blockLen:s,isLE:o}=this,{pos:c}=this;n[c++]=128,b(this.buffer.subarray(c)),this.padOffset>s-c&&(this.process(r,0),c=0);for(let a=c;a<s;a++)n[a]=0;r.setBigUint64(s-8,BigInt(this.length*8),o),this.process(r,0);let i=E(t),x=this.outputLen;if(x%4)throw new Error("_sha2: outputLen must be aligned to 32bit");let h=x/4,d=this.get();if(h>d.length)throw new Error("_sha2: outputLen bigger than state");for(let a=0;a<h;a++)i.setUint32(4*a,d[a],o)}digest(){let{buffer:t,outputLen:n}=this;this.digestInto(t);let r=t.slice(0,n);return this.destroy(),r}_cloneInto(t){t||(t=new this.constructor),t.set(...this.get());let{blockLen:n,buffer:r,length:s,finished:o,destroyed:c,pos:i}=this;return t.destroyed=c,t.finished=o,t.length=s,t.pos=i,s%n&&t.buffer.set(r),t}clone(){return this._cloneInto()}},l=Uint32Array.from([1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225]);var Z=Uint32Array.from([1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298]),y=new Uint32Array(64),F=class extends I{constructor(t){super(64,t,8,!1)}get(){let{A:t,B:n,C:r,D:s,E:o,F:c,G:i,H:x}=this;return[t,n,r,s,o,c,i,x]}set(t,n,r,s,o,c,i,x){this.A=t|0,this.B=n|0,this.C=r|0,this.D=s|0,this.E=o|0,this.F=c|0,this.G=i|0,this.H=x|0}process(t,n){for(let a=0;a<16;a++,n+=4)y[a]=t.getUint32(n,!1);for(let a=16;a<64;a++){let A=y[a-15],g=y[a-2],G=u(A,7)^u(A,18)^A>>>3,C=u(g,17)^u(g,19)^g>>>10;y[a]=C+y[a-7]+G+y[a-16]|0}let{A:r,B:s,C:o,D:c,E:i,F:x,G:h,H:d}=this;for(let a=0;a<64;a++){let A=u(i,6)^u(i,11)^u(i,25),g=d+A+j(i,x,h)+Z[a]+y[a]|0,C=(u(r,2)^u(r,13)^u(r,22))+W(r,s,o)|0;d=h,h=x,x=i,i=c+g|0,c=o,o=s,s=r,r=g+C|0}r=r+this.A|0,s=s+this.B|0,o=o+this.C|0,c=c+this.D|0,i=i+this.E|0,x=x+this.F|0,h=h+this.G|0,d=d+this.H|0,this.set(r,s,o,c,i,x,h,d)}roundClean(){b(y)}destroy(){this.set(0,0,0,0,0,0,0,0),b(this.buffer)}},D=class extends F{constructor(){super(32);f(this,"A",l[0]|0);f(this,"B",l[1]|0);f(this,"C",l[2]|0);f(this,"D",l[3]|0);f(this,"E",l[4]|0);f(this,"F",l[5]|0);f(this,"G",l[6]|0);f(this,"H",l[7]|0)}};var $=T(()=>new D,V(1));function R(e){let t=/(?:^|;\s*)SEID=([0-9a-fA-F]{64,})(?=;|$)/.exec(e),n=/(?:^|;\s*)CID=([0-9a-fA-F]{32,})(?=;|$)/.exec(e);return t&&n?t[1]+":"+n[1]:""}function tt(e){return!!R(e)}var _=e=>Uint8Array.from(e,t=>t.charCodeAt(0));function et(e,t){let n=R(e);if(!n)throw Error("Missing 115 session");let r=_(n);try{return M($,r,_("RE0-Rex/115/share/v1"),_(t),256)}finally{r.fill(0)}}return Y(nt);})();
/*! Bundled license information:

@noble/hashes/utils.js:
  (*! noble-hashes - MIT License (c) 2022 Paul Miller (paulmillr.com) *)
*/

function bytes(value) {
  if (typeof value === "number") return Number.isSafeInteger(value) && value > 0 ? value : 0;
  var m = /^\s*(\d+(?:\.\d+)?)\s*([kmgt]?)(i?)b?\s*$/i.exec(String(value || ""));
  const n = m
    ? Math.round(Number(m[1]) * Math.pow(m[3] ? 1024 : 1000, " KMGT".indexOf(m[2].toUpperCase())))
    : 0;
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}
function sizeText(value) {
  var n = bytes(value);
  if (!n) return "大小未知";
  return n >= 1073741824 ? (n / 1073741824).toFixed(2) + " GiB" : (n / 1048576).toFixed(1) + " MiB";
}
function rateInfo(x, text) {
  var stream = Number(x.videoStreamBps);
  if (stream > 0 && isFinite(stream)) return { value: stream / 1e6, source: "视频流元数据" };
  var m =
    /(?:视频(?:平均)?码率|视频比特率|video[ ._-]*(?:bit[ _-]?rate|码率))\s*[:：=]?\s*(\d+(?:\.\d+)?)\s*([kmg]?)\s*(?:b(?:it)?(?:ps|\/s)|比特\/秒)/i.exec(
      text,
    );
  var tagged = m ? Number(m[1]) * { "": 1e-6, k: 0.001, m: 1, g: 1000 }[m[2].toLowerCase()] : 0;
  if (tagged > 0) return { value: tagged, source: "标注视频" };
  var duration = Number(x.exactSeconds),
    size = bytes(x.fileBytes);
  if (
    size &&
    duration > 0 &&
    isFinite(duration) &&
    x.singleFile === true &&
    !x.collection &&
    !/\b(?:BDMV|ISO|MULTI[ .-]?DISC|(?:DISC|DISK|CD)[ ._-]?\d+)\b|合集|整季|多碟/i.test(text)
  )
    return { value: (size * 8) / duration / 1e6, source: "估算总" };
  return { value: 0, source: "未知" };
}
function tagsFor(s) {
  var rules = [
    ["2160P", /2160[pi]?|(?:^|[^a-z0-9])4k\b|UHD/i],
    ["1080P", /1080[pi]?/i],
    ["720P", /720p/i],
    ["UHD Blu-ray", /UHD[ ._-]*(?:BD|Blu[ -]?ray)/i],
    ["REMUX", /remux/i],
    ["BDMV", /BDMV/i],
    ["ISO", /\biso\b/i],
    ["WEB-DL", /web[ ._-]?dl/i],
    ["DV", /dolby[ ._-]?vision|杜比视界|\b(?:dv|dovi)\b/i],
    ["HDR10+", /hdr10(?:\+|plus)/i],
    ["HDR10", /hdr10(?!\+|plus)/i],
    ["HDR", /\bhdr\b/i],
    ["SDR", /\bsdr\b/i],
    ["HEVC", /hevc|[hx]\.?265/i],
    ["AVC", /avc|[hx]\.?264/i],
    ["AV1", /\bav1\b/i],
    ["Dolby Atmos", /atmos|全景声/i],
    ["TrueHD", /true[ .-]?hd/i],
    ["DTS-HD MA", /dts[ ._-]?hd[ ._-]?ma/i],
    ["简中", /简体|简中|简繁|\b(?:chs|zh-hans|zh-cn)\b/i],
    ["繁中", /繁體|繁体|繁中|简繁|\b(?:cht|zh-hant|zh-tw)\b/i],
    [
      "中文字幕",
      /中字|中文字幕|中文内封|简体|繁体|繁體|简繁|简中|繁中|\b(?:chs|cht|zh-(?:cn|tw|hans|hant))\b/i,
    ],
    ["国语", /国语|國語|国配|普通话|\bmandarin\b/i],
  ];
  return rules.filter((r) => r[1].test(s)).map((r) => r[0]);
}
function describe(x, c) {
  var s = x.text || "",
    tags = tagsFor(s),
    rate = rateInfo(x, s);
  var height = tags.includes("2160P")
    ? 2160
    : tags.includes("1080P")
      ? 1080
      : tags.includes("720P")
        ? 720
        : 0;
  var pref = String(c.prefer || "")
    .toUpperCase()
    .split(/[ ,，]+/)
    .filter(Boolean);
  var score =
    height / 1080 +
    pref.filter((t) => tags.some((a) => a.toUpperCase() === t || (t === "HDR" && /^HDR/.test(a)))).length;
  var label = rate.value ? rate.source + "码率 " + rate.value.toFixed(2) + " Mbps" : "码率未知";
  return Object.assign({}, x, {
    height: height,
    score: score,
    rate: rate,
    label: [label, tags.join(" "), x.sizeLabel, x.group && "发布组 " + x.group, x.state]
      .filter(Boolean)
      .join(" · "),
  });
}
function ranked(rows, c) {
  const sizeOf = (x) => (x.file ? bytes(x.file.size) : x.shareBytes || 0);
  const costOf = (x) => (x.owned ? 0 : x.price != null ? x.price : 999999);
  const unlockTier = (x) => (x.owned ? 2 : x.price === 0 ? 1 : 0);
  const sortBy = (c && c.sortBy) || "size";
  var list = rows.map((x) => describe(x, c));
  return list.sort(function (a, b) {
    var sz = sizeOf(b) - sizeOf(a),
      pts = costOf(a) - costOf(b),
      ul = unlockTier(b) - unlockTier(a),
      rate = b.rate.value - a.rate.value;
    if (sortBy === "points") return pts || sz || ul || rate || String(a.text).localeCompare(String(b.text));
    if (sortBy === "unlocked") return ul || sz || pts || rate || String(a.text).localeCompare(String(b.text));
    return sz || ul || pts || rate || String(a.text).localeCompare(String(b.text));
  });
}
// Use explicit labels only. Releases without a season label are still eligible.
function seasonLabels(text) {
  const labels = new Set();
  const words = "零一二三四五六七八九";
  let previous;
  for (const label of String(text || "").matchAll(
    /(?:^|[^a-z0-9])(?:season|s)[ ._-]*(\d{1,3})(?!\d)|第\s*(\d{1,3}|[零一二两三四五六七八九十]{1,3})\s*季/gi,
  )) {
    const raw = label[1] || label[2];
    let season = Number(raw);
    if (!Number.isInteger(season)) {
      const parts = raw.replace(/两/g, "二").split("十");
      season =
        parts.length === 2
          ? (parts[0] ? words.indexOf(parts[0]) : 1) * 10 + (parts[1] ? words.indexOf(parts[1]) : 0)
          : words.indexOf(parts[0]);
    }
    if (season < 0) continue;
    // Preserve intervening seasons for an explicit range, such as S01–S03.
    const tween = previous
      ? text.slice(previous.end, label.index).trim() + label[0].match(/^[\-–—~～至到]?/)[0]
      : "";
    if (
      previous &&
      /^[-–—~～至到]$/.test(tween) &&
      season > previous.season &&
      season - previous.season <= 30
    )
      for (let n = previous.season + 1; n < season; n++) labels.add(n);
    labels.add(season);
    previous = { season, end: label.index + label[0].length };
  }
  return labels;
}
function episodeOf(s) {
  var m = /(?:^|[^a-z0-9])s(\d{1,3})[ ._-]*e(?:p)?(\d{1,4})(?!\d)/i.exec(s);
  if (m) return { season: +m[1], episode: +m[2] };
  var sn = /(?:\bs|season[ ._-]*)(\d{1,3})\b|第(\d{1,3})季/i.exec(s);
  var ep =
    /(?:\bep?[ ._-]*(\d{1,4})(?!\d)|第\s*(\d{1,4})\s*[话集話]|\[(\d{1,3})\]|(?:^|\/)(\d{1,3})(?=\.[a-z0-9]{2,4}$)|[ \t]-[ \t]+(\d{1,3})(?:v\d+)?(?=[ \t._\[(]|$))/i.exec(
      s,
    );
  return {
    season: sn ? +(sn[1] || sn[2]) : 0,
    episode: ep ? +(ep[1] || ep[2] || ep[3] || ep[4] || ep[5]) : 0,
  };
}
function extra(s) {
  return /(?:^|[\/ ._-])(?:samples?|trailers?|extras?|featurettes?|teasers?|previews?|bonus|behind[ ._-]the[ ._-]scenes)(?:[\/ ._-]|$)|花絮|预告|特典|小样|制作特辑|片段|封面/i.test(
    s,
  );
}
function isDiscImage(s) {
  return /\.iso\s*$/i.test(s);
}
function isVideo(s) {
  return /\.(mkv|mp4|m4v|mov|avi|ts|m2ts|webm|wmv|flv|mpg|mpeg|iso)$/i.test(s) && !extra(s);
}
function isSub(s) {
  return /\.(srt|ass|ssa|vtt)$/i.test(s);
}
function matchingSubs(f, files) {
  var base = f.path.replace(/\.[^/.]+$/, "").toLowerCase();
  return files.filter(
    (x) =>
      isSub(x.path) &&
      x.path.toLowerCase().startsWith(base + ".") &&
      /^(?:[._-](?:zh|cn|tw|chs|cht|eng?|hans|hant|简体|繁体|简中|繁中|双语|forced|default))*\.(?:srt|ass|ssa|vtt)$/i.test(
        x.path.slice(base.length),
      ),
  );
}

// First-party RE0 form. Only inspect HTML and literal metadata, never execute page scripts.
var RE_ORIGIN = "https://re0.me";
function readFormCookies(headers) {
  var raw = header(headers, "set-cookie"),
    result = {};
  // Some hosts combine Set-Cookie lines. Commas inside Expires do not end a cookie.
  for (var line of raw.split(/\r?\n|,\s*(?=[\w.-]+=)/)) {
    var pair = /^\s*(hdh_sa_token|token|csrf_access_token)=([^;,\s]*)/.exec(line);
    if (!pair) continue;
    var name = pair[1],
      val = pair[2],
      age = /;\s*max-age=(-?\d+)/i.exec(line);
    var date = /;\s*expires=([^;]+)/i.exec(line);
    var expires = age ? Date.now() + 1000 * Number(age[1]) : date ? Date.parse(date[1]) : 0;
    if (
      !val ||
      !/^[-!#$%&'*+.\/:<=>?@A-Z\[\]^_`a-z{|}~0-9]+$/.test(val) ||
      ((age || date) && isFinite(expires) && expires <= Date.now())
    ) {
      delete result[name];
      continue;
    }
    result[name] = { val: val, expires: expires || 0 };
  }
  return result;
}
function checkService(service, c) {
  if (c?._review !== service && get("verify." + service))
    fail("VERIFY", "请先在官网完成验证，再手动搜索「" + service + "登录」");
  const pause = servicePause(service);
  if (pause) fail("RATE", pause);
}
function pauseKey(service) {
  return service === "115" ? "panCooldown" : "cooldown";
}
function recordPause(service, cause, until = Date.now() + 120000) {
  const key = pauseKey(service);
  if (Number(get(key)) >= until) return;
  put(key, until);
  put(key + ".cause", { until, cause });
}
function servicePause(service) {
  const key = pauseKey(service),
    until = Number(get(key));
  const seconds = Math.ceil((until - Date.now()) / 1000);
  if (!(seconds > 0)) return "";
  const info = get(key + ".cause");
  const why = info?.until === until ? info.cause : service + " 旧版暂停记录，原因未知";
  return why + " · 本机暂停，剩余 " + seconds + " 秒";
}
function verificationRequired(service) {
  put("verify." + service, true);
  fail("VERIFY", "请在 " + service + " 官网完成验证，再手动搜索「" + service + "登录」");
}
// Count operations, not individual HTTP steps. Cache clearing never resets these counters.
function localPermit(key, maximum, label, commit = true) {
  const now = Date.now();
  const name = "limit." + key;
  const recent = (get(name) || []).filter((t) => t > now - 60000);
  if (recent.length >= maximum)
    fail(
      "LOCAL_LIMIT",
      label + "已达本机上限，请等待 " + Math.ceil((recent[0] + 60000 - now) / 1000) + " 秒",
    );
  if (commit) put(name, recent.concat(now));
}
function sessionFor(c) {
  return String((c && c.reCookie) || "").trim();
}
function loginStatus() {
  var c = cfg();
  return sessionFor(c)
    ? "RE0 Cookie 已配置，可搜索「RE0登录」验证或「RE0搜索」测试资源"
    : "尚未配置 RE0 Cookie，请在模块设置中填写 RE0 Cookie";
}
async function verifyReSession(c) {
  try {
    await account(c);
  } catch (e) {
    if (e.code !== "UNVERIFIED") throw e;
    await resources(Object.assign({}, c, { paid: "1", minRate: 0, minRes: 0 }), {
      type: "movie",
      id: 157336,
    });
  }
}

function flightText(html) {
  var chunks = [],
    re = /self\.__next_f\.push\((\[.*?\])\)\s*<\/script>/gs,
    m;
  while ((m = re.exec(html))) {
    try {
      var row = JSON.parse(m[1]);
      if (row[0] === 1 && typeof row[1] === "string") chunks.push(row[1]);
    } catch (ignore) {}
  }
  return chunks.join("") || html;
}
// 只读 JSON，不执行页面脚本；遇到嵌套结构、转义引号和跨块字符串也保持对象边界。
function fieldObject(s, key) {
  var m = new RegExp('"' + key + '"\\s*:\\s*(?=\\{)').exec(s);
  if (!m) return null;
  var start = m.index + m[0].length,
    depth = 0,
    quoted = false;
  for (var i = start; i < s.length; i++) {
    var ch = s[i];
    if (quoted && ch === "\\") {
      i++;
      continue;
    }
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === "{") depth++;
    if (!quoted && ch === "}" && --depth === 0) {
      try {
        return JSON.parse(s.slice(start, i + 1));
      } catch (ignore) {
        break;
      }
    }
  }
  fail("SCHEMA", "RE0 分组数据不完整或格式变化");
}
function challengePage(s) {
  return /<title>\s*(?:Just a moment|Attention required|安全验证|人机验证)|cf-chl-widget|\/security-check\?challenge=|abuse_challenge_required/i.test(
    s,
  );
}
function checkPage(s, loginScreen) {
  if (challengePage(s)) verificationRequired("RE0");
  if (!loginScreen && /<title>\s*(?:登录|登入|Login)|NEXT_REDIRECT;(?:replace|push);\/login[?;]/i.test(s))
    fail("AUTH", "RE0 登录失效");
}
function detailRoute(r) {
  var body = flightText(String(r.data)).replace(/\\\//g, "/");
  checkPage(body);
  var current = header(r.headers, "x-current-path") || header(r.headers, "x-current-url");
  var redirect = body.match(/NEXT_REDIRECT;(?:replace|push);(\/(?:movie|tv)\/[A-Za-z0-9_-]+);30[378];/);
  if (redirect) return redirect[1];
  if (/^\/(?:movie|tv)\/[A-Za-z0-9_-]+$/.test(current.split("?")[0])) return current.split("?")[0];
  if (/NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/.test(body)) fail("NO_MEDIA", "RE0 找不到该作品");
  if (/"groupData"\s*:/.test(body)) return "";
  fail("SCHEMA", "RE0 未返回可识别的详情路径");
}
function shareFromText(text) {
  var s = String(text)
    .replace(/\\u0026|&amp;/gi, "&")
    .replace(/\\\//g, "/")
    .replace(/\\"/g, '"');
  var re =
      /https?:\/\/(?:[a-z0-9-]+\.)*(?:115\.com|115cdn\.com|anxia\.com)\/s\/([a-z0-9]+)\/?([?#][^\s<>"'\\，]*)?(?=$|[\s<>"'\\，])/gi,
    m;
  while ((m = re.exec(s))) {
    var password = /(?:[?&#])(?:password|receive_code|pwd)=([a-z0-9]{4})(?:[&#]|$)/i.exec(m[2] || "");
    if (!password)
      password =
        /(?:提取码|访问码|密码|["'](?:password|pwd|receive_?code)["'])\s*[:=：]?\s*["']?([a-z0-9]{4})(?![a-z0-9])/i.exec(
          s.slice(Math.max(0, m.index - 90), re.lastIndex + 100),
        );
    if (password) return { share_code: m[1], receive_code: password[1] };
  }
  return null;
}
function parseShare(s) {
  var result = shareFromText(s);
  check(result, "SHARE_FORMAT", "需有效 115 分享链接和四位提取码");
  return result;
}
function qualityKey(media, slug) {
  return ["quality", media.type, media.id, media.season, media.episode, slug].join(".");
}
function rememberQuality(c, media, row, files) {
  // 只有单部正片或精确匹配的一个剧集才允许回填到版本列表。
  if (!media || !row.slug || (media.type === "tv" && !(media.season && media.episode))) return;
  var matches = files.filter(function (f) {
    if (!isVideo(f.path)) return false;
    if (media.type === "movie") return true;
    var ep = episodeOf(f.path);
    return ep.season === media.season && ep.episode === media.episode;
  });
  if (matches.length !== 1) return;
  var file = matches[0];
  var detail = {
    videoStreamBps: file.videoStreamBps,
    fileBytes: file.size,
    exactSeconds: file.seconds,
    singleFile: true,
    text: row.text + " " + file.path,
  };
  temp(qualityKey(media, row.slug), detail, c);
}
// Extensible cloud drive registry. Add future providers by implementing the 5 adapter methods and setting enabled: true.
const CLOUD_DRIVERS = {
  "115": {
    id: "115",
    name: "115网盘",
    enabled: true,
    matchWebsite: (w) => /^115(?:pan)?$/i.test(String(w || "")),
    parseShare: (text) => shareFromText(text),
    identity: (c) => panIdentity(c),
    scan: (c, share, budget) => scan(c, share, budget),
    shareStream: (c, share, file) => shareOriginal(c, share, file),
  },
  aliyun: {
    id: "aliyun",
    name: "阿里云盘",
    enabled: false,
    matchWebsite: (w) => /^(?:ali(?:yun)?(?:pan)?|alipan)$/i.test(String(w || "")),
  },
  quark: {
    id: "quark",
    name: "夸克网盘",
    enabled: false,
    matchWebsite: (w) => /^quark$/i.test(String(w || "")),
  },
  uc: {
    id: "uc",
    name: "光鸭/UC",
    enabled: false,
    matchWebsite: (w) => /^(?:uc|guangya|gy)$/i.test(String(w || "")),
  },
  baidu: {
    id: "baidu",
    name: "百度网盘",
    enabled: false,
    matchWebsite: (w) => /^(?:baidu|bdpan)$/i.test(String(w || "")),
  },
  pan123: {
    id: "pan123",
    name: "123云盘",
    enabled: false,
    matchWebsite: (w) => /^(?:123(?:pan)?|pan123)$/i.test(String(w || "")),
  },
};
function resolveDriver(website) {
  for (var drv of Object.values(CLOUD_DRIVERS)) {
    if (drv.matchWebsite(website)) return drv;
  }
  return null;
}
function getDriver(id) {
  var drv = CLOUD_DRIVERS[id || "115"];
  check(drv && drv.enabled, "DRIVER", "暂未启用该网盘驱动：" + String(id || "未知"));
  return drv;
}
function asResource(row, drv) {
  var price = /^\d+$/.test(String(row.unlock_points)) ? Number(row.unlock_points) : null;
  var owned = [true, 1, "1"].includes(row.is_unlocked);
  var status = owned ? "已解锁" : price === 0 ? "免费" : price === null ? "积分未知" : "未解锁";
  if (price !== null) status += " " + price + " 分";
  var raw = [
    row.title,
    row.remark,
    row.video_resolution,
    row.subtitle_language,
    row.audio_language,
    row.video_codec,
    row.audio_codec,
    row.video_bitrate_label,
    row.video_bitrate ? "视频码率 " + row.video_bitrate : "",
  ]
    .filter(Boolean)
    .join(" ");
  var name = String(row.remark || row.title || "115 资源")
    .replace(/https?:\/\/\S+/gi, "")
    .slice(0, 130);
  var provider = drv || resolveDriver(row.website) || CLOUD_DRIVERS["115"];
  return {
    driver: provider.id,
    slug: row.slug,
    route: "/resource/" + String(row.website).toLowerCase() + "/" + row.slug,
    name: name,
    text: raw,
    group: row.release_group || row.releaseGroup,
    state: status,
    owned: owned,
    locked: row.is_unlocked === false,
    price: price,
    shareBytes: bytes(row.share_size),
    sizeLabel: row.share_size ? "分享 " + sizeText(row.share_size) : "",
    share: owned || price === 0 ? provider.parseShare(JSON.stringify(row)) : null,
  };
}
function readGroups(html) {
  checkPage(html);
  var s = flightText(html);
  checkPage(s);
  var groups = fieldObject(s, "groupData");
  if (!groups) {
    if (/"kind"\s*:\s*"error"/.test(s)) fail("RE0_ERROR", "RE0 详情内部请求失败，请检查网站与会话");
    if (/"kind"\s*:\s*"(?:unauthorized|login_required|login)"/.test(s)) fail("AUTH", "RE0 需要登录");
    if (/>(?:暂无资源|暂时没有资源|尚无资源|暂无网盘资源)</.test(html)) fail("NO_RESOURCES", "RE0 暂无资源");
    fail("SCHEMA", "RE0 未返回 groupData，请检查会话或页面结构");
  }
  var rows = [],
    seen = new Set(),
    count = 0,
    sites = 0,
    matches = 0;
  for (var group of Object.values(groups)) {
    check(Array.isArray(group), "SCHEMA", "RE0 分组格式变化");
    for (var row of group) {
      count++;
      if (!row || row.website == null) continue;
      sites++;
      var drv = resolveDriver(row.website);
      if (!drv || !drv.enabled) continue;
      matches++;
      check(/^[a-z0-9_-]{1,128}$/i.test(String(row.slug || "")), "SCHEMA", "资源条目缺少有效标识");
      if (
        seen.has(row.slug) ||
        row.is_invalid === true ||
        row.is_deleted === true ||
        row.is_valid === false ||
        /^(expired|invalid|deleted|banned)$/i.test(row.resource_validate_status || "")
      )
        continue;
      seen.add(row.slug);
      rows.push(asResource(row, drv));
    }
  }
  check(count, "NO_RESOURCES", "影片存在，分组为空");
  check(sites, "SCHEMA", "资源缺少 website 字段");
  check(matches, "NO_115", "该作品没有 115 资源");
  check(rows.length, "INVALID", "115 资源均已失效");
  return rows;
}
async function rePage(c, path, anonymous) {
  var cookie = anonymous ? "" : sessionFor(c);
  return await fetchRePage(c, path, anonymous, cookie);
}
async function fetchRePage(c, path, anonymous, cookie) {
  check(
    anonymous === true || (cookie && /(?:^|;\s*)token=[^;]+/.test(cookie)),
    "RE0_CONFIG",
    "请在模块设置中填写有效的 RE0 Cookie（含 token=...）",
  );
  check(/^\/(?!\/)[a-zA-Z0-9/_-]*$/.test(path), "ROUTE", "RE0 路径无效");
  var phase =
    path === "/"
      ? "账号"
      : path.startsWith("/tmdb/")
        ? "作品入口"
        : path.startsWith("/resource/")
          ? "分享页"
          : "资源详情";
  var r = await http(c, "RE0 " + phase, {
    url: "https://re0.me" + path,
    decodable: false,
    timeout: 25,
    headers: Object.assign(anonymous ? {} : { Cookie: cookie }, {
      "User-Agent": UA115,
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "zh-CN,zh;q=0.9",
      "Cache-Control": "no-cache",
      Referer: "https://re0.me/",
    }),
  });
  check(typeof r.data === "string", "SCHEMA", "RE0 未返回网页");
  checkPage(r.data);
  return r;
}
async function account(c) {
  var user = fieldObject(flightText((await rePage(c, "/")).data), "user_meta");
  check(
    user && ("points" in user || "signin_days_total" in user || "checked_in_today" in user),
    "UNVERIFIED",
    "没有可验证的账户字段，请检查会话或页面结构",
  );
}
async function resources(c, media) {
  return rankReleases(c, media, await fetchReleases(c, media));
}
async function fetchReleases(c, media) {
  check(/^(movie|tv)$/.test(media.type) && /^[1-9]\d*$/.test(media.id), "MEDIA", "缺少有效 TMDB ID");
  // Retain the validated redirect only until the detail request completes.
  var key = "route." + media.type + "." + media.id;
  var route = temp(key),
    first;
  if (!route) {
    first = await rePage(c, "/tmdb/" + media.type + "/" + media.id);
    route = detailRoute(first);
    if (route && stillCurrent(c)) temp(key, route, { ttl: 0.75 });
  }
  var detail = route ? await rePage(c, route) : first;
  if (route && stillCurrent(c)) removeKey("tmp." + key);
  return readGroups(detail.data);
}
function rankReleases(c, media, catalog) {
  // The site lists a whole series. Playback observations belong only to one episode.
  const compatible =
    media.type === "tv" && media.season > 0
      ? catalog.filter((row) => {
          const seasons = seasonLabels(row.text);
          return !seasons.size || seasons.has(media.season);
        })
      : catalog;
  check(compatible.length, "EPISODE", "现有候选都标注了其他季，没有第 " + media.season + " 季的候选");
  const rows = compatible.map((row) => Object.assign({}, row, temp(qualityKey(media, row.slug))));
  var list = ranked(
    rows.filter((x) => x.owned || x.price === 0 || c.paid === "1"),
    c,
  );
  if (!list.length && c.paid !== "1" && rows.every((x) => !x.owned && x.price !== 0))
    fail(
      "FILTER",
      "共 " + rows.length + " 条 115 资源，均需积分或价格未知。请在设置中选择「显示，自动模式可扣分」并应用",
    );
  if (c.native115 === "auto") check(list.length, "NO_SIZE", "没有标明有效分享大小的 115 资源，未解锁");
  check(list.length, "FILTER", "存在 115 资源，均被筛选条件隐藏");
  return list;
}
async function releaseShare(c, row) {
  var drv = getDriver(row.driver);
  if (row.share && (row.owned || row.price === 0)) return row.share;
  check(/^\/resource\/[a-z0-9_-]{1,32}\/[\w-]{1,128}$/i.test(row.route), "ROUTE", "资源路径无效");
  temp("lastPage", row.route, c);
  if (!row.owned && row.price !== 0) fail("LOCKED", "收费或积分未知，未扣分。请点击具体资源解锁");
  var html = (await rePage(c, row.route)).data;
  var found = drv.parseShare(flightText(html)) || drv.parseShare(html);
  check(found, "NO_LINK", "未找到可用链接，请核对 RE0 资源页");
  return found;
}

/*
 * 115 file download request/response codec. Client-side interoperability port of
 * https://github.com/SheltonZhu/115driver/tree/4bb5cf8e350124375cd9a7e20743b887fc1f30d6/pkg/crypto/m115
 * Uses the service public key only. Share requests can also use session-derived bytes.
MIT License

Copyright (c) 2022-2024 SheltonZhu

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
function webDownloadSupported() {
  return (
    typeof BigInt === "function" &&
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function" &&
    typeof Uint8Array === "function"
  );
}
function shareDownloadSupported(c) {
  return (
    webDownloadSupported() ||
    (typeof BigInt === "function" && typeof Uint8Array === "function" && Rex115Session.available(c.panCookie))
  );
}
function sessionMaterial(c, args) {
  const sequence = Math.max(Date.now(), Number(get("shareSequence") || 0) + 1);
  check(Number.isSafeInteger(sequence), "STORE", "115 请求计数异常，已停止取链");
  put("shareSequence", sequence);
  check(get("shareSequence") === sequence, "STORE", "无法保留 115 请求计数，已停止取链");
  return Rex115Session.derive(c.panCookie, JSON.stringify([WidgetMetadata.id, sequence, args]));
}
function downloadPacket(pickcode, shareRequest, material) {
  check(
    webDownloadSupported() || !!material,
    "RUNTIME",
    "当前运行时缺少安全随机数或 BigInt，请配置 115 官方授权",
  );
  if (!shareRequest) check(/^[a-z0-9]{1,64}$/i.test(pickcode), "PICK", "115 文件标识无效");
  function bytesFromHex(hex) {
    return hex.match(/../g).map((x) => parseInt(x, 16));
  }
  var table = bytesFromHex(
    "f0e569aebfdcbf8a1a45e8be7da673b8de8fe7c445da86c49b648b146ab4f1aa3801359e26692c86006b4fa5363462a62a966818f24afdbd6b978f4d8f8913b76c8e93ed0e0d483ed72f88d8fefe7e8650954fd1eb832634db667b9c7e9d7a8132eab633de3aa95934663baaba816048b9d5819cf86c8477ff5478265fbee81e369f34805c452c9b76d51b8fccc3b8f5",
  );
  var client = bytesFromHex("7806ad4c33865d184c013f46");
  var publicModulus = BigInt(
    "0x8686980c0f5a24c4b9d43020cd2c22703ff3f450756529058b1cf88f09b8602136477198a6e2683149659bd122c33592fdb5ad47944ad1ea4d36c6b172aad6338c3bb6ac6227502d010993ac967d1aef00f0c8e038de2e4d3bc2ec368af2e9f10a6f1eda4f7262f136420c07c331b871bf139f74f3010e3c4fe57df3afb71683",
  );
  let offset = 0;
  function random(n) {
    if (!material) return Array.from(crypto.getRandomValues(new Uint8Array(n)));
    check(offset + n <= material.length, "RUNTIME", "本次取链数据不足，已停止请求");
    const bytes = Array.from(material.subarray(offset, offset + n));
    offset += n;
    return bytes;
  }
  function derive(seed, n) {
    return seed.slice(0, n).map((x, i) => ((x + table[n * i]) & 255) ^ table[n * (n - 1 - i)]);
  }
  function transform(data, k) {
    var rem = data.length % 4;
    return data.map((x, i) => x ^ k[(i < rem ? i : i - rem) % k.length]);
  }
  function publicOp(block) {
    var value = BigInt("0x" + block.map((x) => x.toString(16).padStart(2, "0")).join(""));
    check(value < publicModulus, "DOWNLOAD_FORMAT", "115 消息格式异常");
    var out = value;
    for (var i = 0; i < 16; i++) out = (out * out) % publicModulus;
    return bytesFromHex(((out * value) % publicModulus).toString(16).padStart(256, "0"));
  }
  var alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function encode(data) {
    var out = "";
    for (var i = 0; i < data.length; i += 3) {
      var chunk = (data[i] << 16) | ((data[i + 1] || 0) << 8) | (data[i + 2] || 0);
      out +=
        alphabet[chunk >>> 18] +
        alphabet[(chunk >>> 12) & 63] +
        (i + 1 < data.length ? alphabet[(chunk >>> 6) & 63] : "=") +
        (i + 2 < data.length ? alphabet[chunk & 63] : "=");
    }
    return out;
  }
  function decode(s) {
    check(
      typeof s === "string" && s.length <= 65536 && s.length % 4 === 0 && /^[a-zA-Z0-9+/]+={0,2}$/.test(s),
      "DOWNLOAD_FORMAT",
      "115 未返回文件数据",
    );
    var acc = 0,
      bits = 0,
      out = [];
    for (var i = 0; i < s.length && s[i] !== "="; i++) {
      acc = (acc << 6) | alphabet.indexOf(s[i]);
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out.push((acc >>> bits) & 255);
      }
    }
    return out;
  }
  var session = random(16),
    key = derive(session, 4);
  var body = Array.from(JSON.stringify(shareRequest || { pickcode: pickcode }), (ch) => ch.charCodeAt(0));
  check(body.length <= 101 && body.every((x) => x < 128), "DOWNLOAD_FORMAT", "115 请求字段过长或格式异常");
  var payload = session.concat(transform(transform(body, key).reverse(), client));
  var pad = [];
  while (pad.length < 125 - payload.length)
    pad.push(...random(125 - payload.length - pad.length).filter((x) => x !== 0));
  var wire = encode(publicOp([0, 2].concat(pad, [0], payload)));
  return {
    data: wire,
    read: function (s) {
      var data = decode(s),
        plain = [];
      check(data.length % 128 === 0, "DOWNLOAD_FORMAT", "115 文件响应不完整");
      for (var at = 0; at < data.length; at += 128) {
        var block = publicOp(data.slice(at, at + 128)),
          split = block.indexOf(0, 2);
        check(
          block[0] === 0 && block[1] === 1 && split >= 10 && block.slice(2, split).every((x) => x === 255),
          "DOWNLOAD_FORMAT",
          "115 服务响应校验失败",
        );
        plain.push(...block.slice(split + 1));
      }
      check(plain.length > 16, "DOWNLOAD_FORMAT", "115 返回空数据");
      var raw = transform(transform(plain.slice(16), derive(plain, 12)).reverse(), key);
      try {
        var text = decodeURIComponent(raw.map((x) => "%" + x.toString(16).padStart(2, "0")).join(""));
        return JSON.parse(text.replace(/("(?:file_id|fid)"\s*:\s*)(\d{16,})(?=[,}\s])/g, '$1"$2"'));
      } catch (e) {
        fail("DOWNLOAD_FORMAT", "115 文件响应无法解析");
      }
    },
  };
}

var UA115 =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
function driveError(d, authMessage = "115 登录或授权失效") {
  var code = Number(d.errno || d.errNo || d.code || 0);
  var msg = String(d.error || d.message || d.errMsg || d.msg || "");
  if (/验证码|验证身份|安全验证|captcha_required|challenge_required/i.test(msg)) verificationRequired("115");
  if (code === 4100008) fail("PASSWORD", "115 提取码错误");
  if (code === 4100010 || code === 4100018) fail("EXPIRED", "115 分享已取消或过期");
  if (code === 50029) fail("SHARE_API", "115 当前不提供该方式的分享直链");
  if (code === 40140117 || code === 190044 || /频繁|频率|稍后再试/.test(msg)) {
    recordPause("115", "115 返回限频提示", Date.now() + 20000);
    fail("RATE", "115 瞬时限频，请约 20 秒后再试");
  }
  if ((code >= 40140121 && code <= 40140126) || /登录|登陆|授权|token|cookie/i.test(msg) || code === 99)
    fail("AUTH", authMessage);
  if (/空间|容量|配额/.test(msg)) fail("SPACE", "115 可用空间不足或超过配额");
  if (/失效|不存在|取消分享|过期|禁止分享/.test(msg)) fail("EXPIRED", "115 链接或文件已失效");
  if (/提取码|访问码|密码/.test(msg)) fail("PASSWORD", "115 提取码错误");
  fail("DRIVE", "115 拒绝请求，错误码 " + (code || "未知"));
}
async function drive(c, path, params) {
  const endpoints = {
    nav: ["https://my.115.com/?ct=ajax&ac=nav", "115 网页会话"],
    "/share/snap": ["https://webapi.115.com/share/snap", "115 分享目录"],
    "/share/downurl": ["https://webapi.115.com/share/downurl", "115 分享原画"],
  };
  check(Object.prototype.hasOwnProperty.call(endpoints, path), "DRIVE", "不支持该网盘请求");
  check(c.panCookie, "PAN_CONFIG", "请先在本机配置 115 Cookie");
  const [url, site] = endpoints[path];
  const headers = {
    "User-Agent": UA115,
    Accept: "application/json",
    Cookie: c.panCookie,
    Referer: "https://115.com/",
  };
  var r = await http(c, site, {
    method: "GET",
    url: url,
    params: params || {},
    headers: headers,
  });
  var d = r.data;
  check(d && typeof d === "object" && "state" in d, "PAN_SCHEMA", "115 响应结构异常，请检查会话");
  if (d.state !== true && d.state !== 1)
    driveError(d, "115 网页 Cookie 登录失效");
  // Only a temporary download cookie, never the user's drive session.
  if (path === "/share/downurl") {
    var match = header(r.headers, "set-cookie").match(/(?:^|[,\s])([a-f0-9]{32}=[a-f0-9]{32})(?:;|$)/i);
    d.downloadCookie = match ? match[1] : "";
  }
  return d;
}
function digits(id) {
  check(
    /^\d+$/.test(String(id)) && (typeof id !== "number" || Number.isSafeInteger(id)),
    "PAN_SCHEMA",
    "115 文件标识缺失或精度丢失",
  );
  return String(id);
}
async function panIdentity(c) {
  const d = (await drive(c, "nav")).data;
  check(d && Number(d.user_id) > 0, "AUTH", "115 无法确认网页账户，请检查 Cookie");
  return digits(d.user_id);
}
function panFile(x, parent) {
  var name = String(x.n || x.fn || x.file_name || x.name || "");
  var dir = x.fc != null ? String(x.fc) === "0" : !(x.fid || x.sha || x.sha1 || x.file_id);
  var fid = digits(dir ? x.cid || x.fid || x.file_id : x.fid || x.file_id || x.cid);
  check(name && fid !== "0", "PAN_SCHEMA", "文件信息不完整");
  var length = Number(x.play_long);
  return {
    id: fid,
    name: name,
    path: parent + name,
    dir: dir,
    size: bytes(x.s || x.fs || x.file_size),
    sha: String(x.sha || x.sha1 || "").toUpperCase(),
    pick: String(x.pc || x.pick_code || x.pickcode || ""),
    seconds: length > 0 && length <= 86400 ? length : 0,
    videoStreamBps: Number(x.video_stream_bps) || 0,
  };
}
async function folderList(c, cid, share, parent, budget) {
  var items = [],
    seen = new Set(),
    limit = 200;
  for (var page = 0; page < 30; page++) {
    const pageKey =
      budget && share && budget.row && budget.row.slug
        ? ["listing", budget.row.slug, cid, items.length].join(".")
        : "";
    const saved = pageKey && temp(pageKey);
    if (saved && saved.share === share.share_code) {
      for (const file of saved.files) {
        const id = (file.dir ? "d" : "f") + file.id;
        check(!seen.has(id), "PAGINATION", "缓存分页重复");
        seen.add(id);
        items.push(file);
      }
      if (saved.done) return items;
      continue;
    }
    if (budget) check(budget.left-- > 0, "SCAN_PAUSED", "已保存已读目录，请再点一次该资源继续查找");
    const first = items.length;
    var params = { cid: digits(cid), offset: items.length, limit: limit, asc: 1, fc_mix: 0 };
    check(share, "SHARE_FORMAT", "缺少分享信息");
    var resp = await drive(c, "/share/snap", Object.assign(params, share));
    var info = share && resp.data && resp.data.shareinfo;
    if (info && info.share_state != null && String(info.share_state) !== "1")
      fail("EXPIRED", "115 分享已失效或暂停");
    var raw = share ? resp.data && resp.data.list : resp.data;
    var total = Number(share ? resp.data && resp.data.count : resp.count);
    check(Array.isArray(raw), "PAN_SCHEMA", "115 文件列表缺失");
    for (var item of raw) {
      var f = panFile(item, parent || "");
      var key = (f.dir ? "d" : "f") + f.id;
      check(!seen.has(key), "PAGINATION", "115 重复返回同一页，请稍后重试");
      seen.add(key);
      items.push(f);
    }
    if (!raw.length && total > items.length) fail("PAGINATION", "文件夹分页提前结束，已停止处理");
    const done = !raw.length || (total > 0 ? items.length >= total : raw.length < limit);
    if (pageKey && stillCurrent(c))
      temp(pageKey, { share: share.share_code, files: items.slice(first), done }, { ttl: 10 });
    if (done) return items;
  }
  fail("LIMIT", "单目录超过 6000 项，请选择较小的目录");
}
// A season numbered zero is explicit special content. An unlabelled folder is a fallback.
function directorySeason(name) {
  const labels = seasonLabels(name);
  return labels.size === 1 ? labels.values().next().value : null;
}
function movieEntries(entries, media) {
  // A collection may contain several sequels. A positive TMDB match beats directory order.
  const matches = [],
    unknown = [];
  for (const f of entries) {
    const tag = /(?:^|[^a-z0-9])tmdb[ ._:=\-]*(\d+)\b/i.exec(f.name);
    if (!tag) unknown.push(f);
    else if (tag[1] === String(media.id)) matches.push(f);
  }
  return matches.length ? matches : unknown;
}
function indexSeason(entries, season) {
  // Some releases keep S01E26 ... S01E50 in a directory explicitly named Season 2.
  // Map only one contiguous numbering sequence. Never guess from the server's file order.
  const videos = entries.filter((f) => !f.dir && isVideo(f.path));
  const positions = videos.map((f) => episodeOf(f.name));
  if (!positions.length || positions.some((ep) => !ep.episode || ep.season !== positions[0].season)) return;
  const encoded = positions[0].season;
  if (encoded === season || (encoded && encoded !== 1) || videos.some((f) => /S0+E\d/i.test(f.name))) return;
  if (!encoded) {
    // Bare numbers in a known season are already season-local, even for an incomplete share.
    for (let i = 0; i < videos.length; i++)
      videos[i].seriesEpisode = { season, episode: positions[i].episode };
    return;
  }
  const numbers = Array.from(new Set(positions.map((ep) => ep.episode))).sort((a, b) => a - b);
  if (numbers.length < 2 || numbers[numbers.length - 1] - numbers[0] + 1 !== numbers.length) return;
  if (encoded === 1 && numbers[0] === 1) return;
  for (let i = 0; i < videos.length; i++)
    videos[i].seriesEpisode = { season, episode: positions[i].episode - numbers[0] + 1 };
}
async function scan(c, share, budget) {
  var queue = [{ id: "0", path: "" }],
    seen = new Set(),
    files = [],
    discImage = false;
  while (queue.length) {
    var folder = queue.shift();
    if (seen.has(folder.id)) continue;
    check(seen.size < 32 && files.length < 3000, "LIMIT", "分享目录过大，请改用单季分享");
    seen.add(folder.id);
    const targeted = [];
    let entries;
    try {
      entries = await folderList(c, folder.id, share, folder.path, budget);
    } catch (e) {
      if (e.code !== "SCAN_PAUSED" || !budget?.complete || !files.some((f) => isVideo(f.path))) throw e;
      budget.partial = true;
      break;
    }
    if (budget?.media.type === "movie") entries = movieEntries(entries, budget.media);
    const season =
      folder.season ??
      (seen.size === 1 && budget?.media.type === "tv" ? directorySeason(budget.row?.text) : null);
    if (season > 0) indexSeason(entries, season);
    for (var item of entries) {
      if (extra(item.path)) continue;
      if (item.dir) {
        if (budget && budget.media && budget.media.type === "tv") {
          const sn = directorySeason(item.name);
          if (budget.media.season && sn !== null && sn !== budget.media.season) continue;
          if (sn !== null || folder.target || season > 0) {
            targeted.push({ id: item.id, path: item.path + "/", target: true, season: sn ?? season });
            continue;
          }
        }
        queue.push({ id: item.id, path: item.path + "/" });
      } else if (isVideo(item.path) || isSub(item.path)) files.push(item);
      else if (isDiscImage(item.path)) discImage = true;
    }
    if (targeted.length) queue.unshift(...targeted);
    if (budget?.media && !budget.complete && nativeVideos(files, budget.media, budget.row, c).length) break;
  }
  const hasVideo = files.some((f) => isVideo(f.path));
  check(hasVideo, "NO_VIDEO", "分享目录中没有可播放的视频或 ISO 文件");
  return files;
}
function validDownload(url) {
  return (
    typeof url === "string" &&
    /^https:\/\/(?:[a-z0-9-]+\.)*(?:115\.com|115cdn\.(?:com|net)|anxia\.com)\/[^\s\\]+$/i.test(url) &&
    !/\/s\/|\.m3u8(?:$|[?#])|\/login(?:\/|[?#]|$)/i.test(url)
  );
}
function card(id, title, extra) {
  return Object.assign({ type: "url", id: id, link: id, title: title }, extra || {});
}
function queryParts(input) {
  var text = String(input || "").trim(),
    year = "",
    se = { season: 0, episode: 0 };
  text = text
    .replace(/(?:^|\s*)(S\d{1,2}(?:E\d{1,4})?|第\d+季(?:第\d+[集话])?)$/i, function (_, tag) {
      se = episodeOf(tag);
      return "";
    })
    .trim();
  text = text
    .replace(/[（(]((?:19|20)\d\d)[)）]$/, function (_, y) {
      year = y;
      return "";
    })
    .trim();
  var names = Array.from(
    new Set(
      text
        .split(/[|｜]/)
        .map((t) => t.trim())
        .filter(Boolean),
    ),
  );
  check(names.length <= 3, "QUERY", "每次最多查询三个别名");
  return { names: names, year: year, season: se.season, episode: se.episode };
}
async function searchCatalog(p) {
  var q = queryParts(p.keyword),
    page = Number(p.page || 1),
    output = [],
    seen = new Set();
  if (!q.names.length) return [];
  sweep();
  check(Number.isInteger(page) && page >= 1 && page <= 500, "PAGE", "页码需为 1 至 500");
  for (var name of q.names) {
    var result;
    try {
      result = await Widget.tmdb.get("search/multi", {
        params: { query: name, page: page, language: "zh-CN", include_adult: "false" },
      });
    } catch (e) {
      if (/429/.test(String(e.message))) fail("RATE", "TMDB 访问过频");
      fail("TMDB", "TMDB 查询失败，请检查网络或授权");
    }
    check(result && Array.isArray(result.results), "TMDB_SCHEMA", "TMDB 列表字段异常");
    for (var x of result.results) {
      var type = x.media_type;
      if (
        !["movie", "tv"].includes(type) ||
        !Number.isSafeInteger(x.id) ||
        x.adult ||
        (q.season && type !== "tv")
      )
        continue;
      var date = x.release_date || x.first_air_date || "",
        year = date.slice(0, 4);
      if (q.year && year !== q.year) continue;
      var id = ["media", type, x.id, q.season, q.episode].join(".");
      if (seen.has(id)) continue;
      seen.add(id);
      var title = x.title || x.name || x.original_title || x.original_name;
      var media = {
        id: x.id,
        type: type,
        title: title,
        season: q.season,
        episode: q.episode,
        poster: x.poster_path || "",
      };
      temp(id, media, { ttl: 60 });
      output.push(
        card(id, title + (year ? " (" + year + ")" : ""), {
          // Rex uses the numeric ID for its native detail and the separate link for our candidates.
          id: x.id,
          type: "tmdb",
          mediaType: type,
          releaseDate: date,
          posterPath: media.poster,
          backdropPath: x.backdrop_path || "",
          description: x.overview || "",
          subtitle: [type === "tv" ? "剧集" : "电影", x.original_title || x.original_name, "TMDB " + x.id]
            .filter(Boolean)
            .join(" · "),
        }),
      );
    }
  }
  return output;
}
function pointText(row) {
  if (!row) return "";
  if (row.owned) return row.price > 0 ? "已解锁(" + row.price + "分)" : "已解锁";
  if (row.price === 0) return "0分";
  if (row.price != null) return row.price + "分";
  return "积分未知";
}
function compactTitle(sizeValue, row) {
  var sz = bytes(sizeValue) ? sizeText(sizeValue) : (row && row.shareBytes ? sizeText(row.shareBytes) : "大小未知");
  var pt = pointText(row);
  return [sz, pt].filter(Boolean).join(" · ");
}
function releaseCards(media, items, c) {
  return items.map(function (row) {
    var id = ["release", media.type, media.id, media.season, media.episode, row.slug].join(".");
    temp(id, { media: media, row: row }, c);
    var title = compactTitle(row.shareBytes, row);
    return card(id, title, {
      subtitle: title,
      description: title,
      posterPath: media.poster,
    });
  });
}
function fileCards(key, media, files, share, c) {
  var choices = [];
  for (var f of files.filter((f) => isVideo(f.path))) {
    var ep = f.seriesEpisode || episodeOf(f.path);
    if (media.season && media.season !== ep.season) continue;
    if (media.episode && media.episode !== ep.episode) continue;
    choices.push({
      text: f.path,
      ep: ep,
      file: f,
      singleFile: true,
      fileBytes: f.size,
      exactSeconds: f.seconds,
      videoStreamBps: f.videoStreamBps,
      sizeLabel: sizeText(f.size),
    });
  }
  check(choices.length, "EPISODE", "没有可明确匹配的季集，请去掉季集条件检查文件名");
  var sorted = ranked(choices, Object.assign({}, c, { minRes: 0, minRate: 0 }));
  check(sorted.length, "NO_SIZE", "匹配的视频没有有效文件大小");
  var scope = "pick." + key;
  temp(scope, { media: media, files: files, share: share }, c);
  var cards = sorted.map(function (x) {
    var id = scope + "." + x.file.id;
    var item = card(id, x.file.name, {
      subtitle: x.label,
      description: x.file.path + " · " + x.label,
    });

    if (x.ep.episode) item.episode = x.ep.episode;
    if (x.ep.season) item.season = x.ep.season;
    return item;
  });
  temp("currentFiles", cards, c);
  return cards;
}
function picked(id) {
  var key = id.slice(0, id.lastIndexOf(".")),
    fid = id.slice(id.lastIndexOf(".") + 1);
  var data = temp(key);
  check(data && Array.isArray(data.files), "STALE", "文件选择过期，请重新打开资源");
  var f = data.files.find((x) => x.id === fid && isVideo(x.path));
  check(f, "STALE", "没有找到所选文件");
  return { data: data, file: f, scope: key };
}
function seriesEpisodes(cards) {
  const episodes = new Map();
  for (const entry of cards) {
    if (!entry.season || !entry.episode) continue;
    const key = entry.season + "." + entry.episode;
    if (!episodes.has(key)) episodes.set(key, entry);
  }
  return [...episodes.values()].sort((a, b) => a.season - b.season || a.episode - b.episode);
}
async function mediaDetail(link, withEpisodes = false) {
  var c = cfg(),
    id = String(link);
  var match = /^media\.(movie|tv)\.(\d+)\.(\d+)\.(\d+)$/.exec(id);
  if (match) {
    var media = temp(id) || {
      type: match[1],
      id: +match[2],
      season: +match[3],
      episode: +match[4],
      title: "TMDB " + match[2],
      poster: "",
    };
    var rows = await nativeRows(c, media);
    const last = temp("nativeLast");
    const panAuth =
      last?.media?.type === media.type && last.media.id === media.id && /^\[AUTH\] 115/.test(last.reason);
    return {
      id: id,
      type: "detail",
      title: media.title,
      posterPath: media.poster,
      description:
        !c.panCookie || panAuth
          ? "已查到 RE0 资源。播放原画需要有效的 115 网页 Cookie。"
          : c.native115 === "auto"
            ? "候选按分享大小排序。影视资源入口优先尝试最大版本，另显示能取链的已解锁或免费版本。也可点选下方其他版本。"
            : "选择下方 115 资源。未授权的资源需先在官网解锁。",
      relatedItems: releaseCards(media, rows.slice(0, 10), c),
    };
  }
  if (id === "manual" || id.startsWith("release.")) {
    var item =
      id === "manual"
        ? { media: { type: "other", title: "备用分享" }, row: { name: "本人提供的分享" } }
        : temp(id);
    check(item, "STALE", "资源选择过期，请重新搜索");
    const series = withEpisodes && item.media.type === "tv";
    if (series) {
      const cache = temp(catalogKey(item.media));
      const current = cache?.rows.find((row) => row.slug === item.row.slug);
      if (current?.owned) item.row = current;
    }
    var share = id === "manual" ? parseShare(c.manual) : await releaseShare(c, item.row);
    if (id !== "manual" && item.row.owned && !item.row.share) {
      item.row.share = share;
      temp(id, item, c);
    }
    const scope = series ? { ...item.media, episode: 0 } : item.media;
    const browse = series ? { left: 12, media: scope, row: item.row, complete: true } : undefined;
    var files = await scan(c, share, browse);
    rememberQuality(c, item.media, item.row, files);
    var cards = fileCards(id, scope, files, share, c);
    if (series) {
      return {
        id,
        type: "detail",
        title: item.media.title,
        posterPath: item.media.poster,
        mediaType: "tv",
        description: browse.partial
          ? "已显示扫描到的分集。重新打开此版本可继续浏览目录。"
          : "选择分集播放 115 原画。",
        episodeItems: seriesEpisodes(cards),
        relatedItems: cards.filter((entry) => !entry.season || !entry.episode),
      };
    }
    return {
      id: id,
      type: "detail",
      title: item.row.name,
      description:
        "选择文件直接播放 115 分享原画，不转存。",
      relatedItems: cards,
    };
  }
  fail("LINK", "无法识别的条目");
}

async function settings(p) {
  check(!p.callbackUrl, "CALLBACK", "不接受外部设置回调");
  if (p.actionId === "runtime") {
    var note = webDownloadSupported()
      ? "分享原画使用系统随机数"
      : shareDownloadSupported(p)
        ? "115 会话派生可用，可直连大文件"
        : "大文件取链需完整 115 Cookie（含 CID、SEID）";
    return {
      message:
        "BigInt " +
        (typeof BigInt === "function" ? "可用" : "缺失") +
        " · 安全随机数 " +
        (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function" ? "可用" : "缺失") +
        "。 " +
        note,
    };
  }
  if (p.actionId === "clear") {
    clearTemp();
    return { message: "已清除本地缓存，不会删除网盘文件" };
  }
  if (p.actionId === "forget") {
    clearTemp();
    removeKey("settings");
    return {
      globalParams: { reCookie: "", panCookie: "", allowPoints: "0" },
      message: "已移除本机设置副本，请核对设置是否清空",
    };
  }
  var c = configFrom(p);
  switch (p.actionId) {
    case "save":
      clearTemp();
      put("settings", c);
      return { message: "设置已保存", refresh: true };
    case "re": {
      await verifyReSession(Object.assign({}, c, { _review: "RE0" }));
      removeKey("verify.RE0");
      return { message: "RE0 Cookie 验证通过" };
    }
    case "groups":
      var rows = await resources(c, { type: "movie", id: 157336 });
      return { message: "星际穿越 · " + rows.length + " 条有效 115 资源" };
    case "pan":
      await panIdentity(Object.assign({}, c, { _review: "115" }));
      removeKey("verify.115");
      return { message: "115 Cookie 验证通过" };
    default:
      fail("ACTION", "未知设置操作");
  }
}

// Only the automatic stream callback may submit the first ranked release.
// The site has no atomic price ceiling. Recheck its live quote immediately before submission.
function unlockForm(page, row) {
  const text = flightText(page.data);
  const token = readFormCookies(page.headers).hdh_sa_token;
  const slug = /"slug"\s*:\s*"([\w-]+)"\s*,\s*"data"\s*:/.exec(text);
  check(slug && slug[1] === row.slug, "PRICE", "详情与候选不一致，未提交");
  const detail = fieldObject(text.slice(slug.index), "data");
  const prices = text.match(
    /"(?:actual_unlock_points|unlock_points|unlockPoints|actualUnlockPoints)"\s*:\s*[^,}\n]+/g,
  );
  check(
    detail &&
      /^115(?:pan)?$/i.test(detail.website) &&
      detail.unlock_points === row.price &&
      prices &&
      prices.every((s) => s.split(":")[1].trim() === String(row.price)),
    "PRICE",
    "详情积分与列表不一致，未提交",
  );
  const field = /"honeypotToken"\s*:\s*("(?:\\.|[^"\\])*")/.exec(text);
  const chunk =
    /static\/chunks\/app\/\(no-layout\)\/resource\/115(?:pan)?\/%5Bslug%5D\/page-[a-z0-9_-]+\.js/i.exec(text);
  check(token && field && chunk, "UNLOCK_FORM", "缺少站点表单或临时 Cookie，未提交");
  return { path: "/_next/" + chunk[0], proof: JSON.parse(field[1]), cookie: token.val };
}
async function unlockReference(c, path) {
  const cacheKey = "action." + path;
  const cached = temp(cacheKey);
  if (cached) return cached;
  const script = await http(c, "RE0 解锁表单", {
    url: RE_ORIGIN + path,
    decodable: false,
    headers: { Accept: "*/*" },
  });
  checkPage(script.data);
  const match = /createServerReference\)\("([a-f0-9]{40,64})",[^()";]{0,230}"unlockResource"\)/i.exec(
    script.data,
  );
  check(match, "UNLOCK_FORM", "无法识别站点解锁操作，未提交");
  return temp(cacheKey, match[1], { ttl: 60 });
}
async function autoShare(c, row, forceUnlock) {
  if (c.allowPoints !== "1" || row.owned || (row.price === 0 && (row.share || !row.locked)) || (!forceUnlock && c.native115 !== "auto") || (c._native && c._native.diagnostic))
    return releaseShare(c, row);
  check(row.price !== null, "PRICE", "该候选未提供解锁报价，未提交");
  check(
    row.locked && Number.isSafeInteger(row.price) && row.price >= 0,
    "PRICE",
    "解锁状态或价格未知，未提交",
  );
  check(
    shareDownloadSupported(c),
    "SHARE_RUNTIME",
    "需 BigInt 和完整 115 网页 Cookie（含 CID、SEID），未解锁",
  );
  const marker = "unlock." + row.slug;
  const cookie = sessionFor(c);
  checkService("115");
  const page = await rePage(c, row.route);
  const visible = shareFromText(flightText(page.data));
  if (visible) return visible;
  check(!get(marker), "PENDING", "已提交过该版本，请核对官网记录。不会重复扣分");
  const form = unlockForm(page, row);
  const ref = await unlockReference(c, form.path);
  await panIdentity(c);
  check(
    stillCurrent(c) && cfg().allowPoints === "1" && (forceUnlock || cfg().native115 === "auto") && sessionFor(c) === cookie,
    "LOGIN_CANCELLED",
    "设置已改变，未提交",
  );
  if (c._native) check(c._native.until - Date.now() >= 1000, "BUDGET", "解锁未开始，重开影片可继续");
  check(!get(marker), "PENDING", "该版本已提交，不重复操作");
  checkService("RE0");
  checkService("115");
  localPermit("link", 12, "原画取链", false);
  // Suppress overlapping payment requests only. A completed purchase of another title is unrelated.
  const active = get("unlockInFlight");
  check(!active || active.until <= Date.now(), "BUSY", "另一版本正在提交，本次未扣分");
  const until = Date.now() + 15000;
  put("unlockInFlight", { slug: row.slug, until });
  const owner = () => {
    const a = get("unlockInFlight");
    return a?.slug === row.slug && a.until === until;
  };
  check(owner(), "BUSY", "另一版本正在提交，本次未扣分");
  put(marker, { at: Date.now(), price: row.price });
  let response;
  try {
    response = await http(c, "RE0 解锁", {
      method: "POST",
      url: RE_ORIGIN + row.route,
      decodable: false,
      headers: {
        Cookie: cookie + "; hdh_sa_token=" + form.cookie,
        Origin: RE_ORIGIN,
        Referer: RE_ORIGIN + row.route,
        "Content-Type": "text/plain;charset=UTF-8",
        Accept: "text/x-component",
        "Next-Action": ref,
        "Next-Url": row.route,
        "Cache-Control": "no-cache",
      },
      data: JSON.stringify([row.slug, form.proof]),
    });
  } catch (e) {
    if (["DENIED", "VERIFY", "RATE", "AUTH"].includes(e.code)) throw e;
    fail("PENDING", "解锁提交结果未知，请核对积分。本机不会重试");
  } finally {
    if (owner()) removeKey("unlockInFlight");
  }
  checkPage(response.data);
  const result = (String(response.data).match(/(?:^|\n)1:([^\r\n]+)/) || [])[1] || "";
  if (/captcha_required|challenge_required|验证码|安全验证/i.test(result)) verificationRequired("RE0");
  if (/too_many_requests|频率过高|操作频繁|请求过于频繁/i.test(result)) {
    recordPause("RE0", "RE0 解锁提示操作频繁");
    fail("RATE", "RE0 限频，请核对解锁记录");
  }
  if (/"success"\s*:\s*false|"(?:error|errorCode)"\s*:\s*["{]/.test(result))
    fail("UNLOCK_FAILED", "站点拒绝解锁，请到官网核对，未重试");
  const share = shareFromText(result) || shareFromText(flightText((await rePage(c, row.route)).data));
  check(share, "PENDING", "解锁后尚未读取到分享，请核对官网记录");
  return share;
}

// Native stream entries must already be playable. Only auto mode can unlock. Never transfer.
// References: 115-station internal/api/sharestrm.go, p115client share_download_url.
async function shareOriginal(c, share, file) {
  check(c.panCookie, "PAN_CONFIG", "请填写本人的 115 网页 Cookie");
  const args = { share_code: share.share_code, receive_code: share.receive_code, file_id: digits(file.id) };
  check(
    /^[a-z0-9]+$/i.test(args.share_code) && /^[a-z0-9]{4}$/i.test(args.receive_code),
    "SHARE_FORMAT",
    "115 分享信息不完整",
  );
  var info,
    headers = { "User-Agent": UA115 };
  if (shareDownloadSupported(c)) {
    const material = webDownloadSupported() ? null : sessionMaterial(c, args);
    let packet;
    try {
      packet = downloadPacket(null, args, material);
    } finally {
      if (material) material.fill(0);
    }
    const response = await http(c, "115 分享原画", {
      method: "POST",
      url: "https://proapi.115.com/app/share/downurl?t=" + Math.floor(Date.now() / 1000),
      data: "data=" + encodeURIComponent(packet.data),
      headers: {
        Cookie: c.panCookie,
        "User-Agent": UA115,
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
    });
    const d = response.data;
    check(d && typeof d === "object" && "state" in d, "PAN_SCHEMA", "115 分享取链响应异常");
    if (d.state !== true && d.state !== 1) driveError(d);
    check(typeof d.data === "string" && d.data, "NO_ORIGINAL", "115 未提供分享文件地址");
    info = packet.read(d.data);
  } else {
    check(
      file.size > 0 && file.size <= 200000000,
      "SHARE_RUNTIME",
      "需 BigInt 和完整 115 网页 Cookie（含 CID、SEID），请搜「RE0自检」",
    );
    const w = await drive(c, "/share/downurl", args);
    info = w.data;
    if (w.downloadCookie) headers.Cookie = w.downloadCookie;
  }
  const url = info && info.url && info.url.url;
  check(validDownload(url), "NO_ORIGINAL", "115 未提供可信 HTTPS 原文件地址");
  check(
    digits(info.fid) === file.id && Number(info.fs) > 0 && (!file.size || Number(info.fs) === file.size),
    "CONFLICT",
    "返回的文件标识或大小不符",
  );
  if (file.sha && info.sha1)
    check(file.sha === String(info.sha1).toUpperCase(), "CONFLICT", "115 文件已改变");
  return { url: url, customHeaders: headers, playerType: "app" };
}
function contextMedia(p) {
  const local = /^media\.(movie|tv)\.(\d+)\.(\d+)\.(\d+)$/.exec(String(p.link || p.id || ""));
  const index = (value) => (/^\d{1,4}$/.test(String(value)) ? Number(value) : 0);
  if (local) {
    // Search links can contain 0.0 as a placeholder. Rex supplies the selected episode at playback.
    p = {
      ...p,
      type: local[1],
      tmdbId: local[2],
      season: index(local[3]) || p.season,
      episode: index(local[4]) || p.episode,
    };
  }
  const suppliedType = String(p.type || p.mediaType || "")
    .trim()
    .toLowerCase();
  p = Object.assign({}, p, { type: suppliedType === "series" ? "tv" : suppliedType });
  const raw = String(p.tmdbId || p.tmdb_id || p.id || "").trim();
  const qualified = /^(?:tmdb\.)?(movie|tv)\.([1-9]\d{0,9})$/.exec(raw);
  if (qualified && p.type && p.type !== "other" && p.type !== qualified[1]) return null;
  const type = qualified ? qualified[1] : p.type,
    id = qualified ? qualified[2] : raw;
  if (!["movie", "tv"].includes(type) || !/^[1-9]\d{0,9}$/.test(id)) return null;

  return {
    type: type,
    id: Number(id),
    season: type === "tv" ? index(p.season) : 0,
    episode: type === "tv" ? index(p.episode) : 0,
    title: String(p.seriesName || "TMDB " + id).slice(0, 120),
    poster: "",
  };
}
function internalNavigation(p) {
  return [p.link, p.id].some((v) => /^(?:notice|approve|release)\./.test(String(v || "")));
}
function nativeStep(run, site) {
  if (!stillCurrent(run.owner)) fail("LOGIN_CANCELLED", "账号已更改，请重开影片");
  recentStatus(
    run.media,
    run.rows,
    [],
    "[WAIT] " + site + " · 第 " + (run.trace.length + 1) + " 次请求",
    run,
  );
}
function recentStatus(media, rows, lines, reason, run) {
  const status = {
    media: media,
    total: rows.length || (/^\[(NO_RESOURCES|NO_115)\]/.test(reason || "") ? 0 : null),
    lines: lines.length,
    reason: reason || "",
    trace: run ? run.trace : [],
    at: Date.now(),
  };
  temp("nativeLast", status, { ttl: 30 });
}
function nativeError(e) {
  return e && e.moduleSafe ? e.message : "[NATIVE] 详情页查询失败";
}
function nativeKey(media) {
  return ["native", media.type, media.id, media.season, media.episode].join(".");
}
function catalogKey(media) {
  return "catalog12." + media.type + "." + media.id;
}
function stillCurrent(c) {
  const current = cfg();
  return current.reCookie === c.reCookie && current.panCookie === c.panCookie;
}
// Only coalesce identical reads within this runtime. No promises or credentials in the cache.
const rowQueries = new Map();
async function nativeRows(c, media) {
  return rankReleases(c, media, await nativeCatalog(c, media));
}
async function nativeCatalog(c, media) {
  const key = catalogKey(media);
  const session = sessionFor(c);
  check(session, "RE0_CONFIG", "请先登录 RE0 或配置备用 Cookie");
  const cached = temp(key);
  if (cached) return cached.rows;
  const previous = rowQueries.get(key);
  if (
    previous &&
    previous.session === session &&
    previous.pan === c.panCookie &&
    previous.mode === c.native115
  )
    return previous.promise;
  checkService("RE0");
  localPermit("lookup", 3, "新查询");
  const task = { session, pan: c.panCookie, mode: c.native115, promise: fetchReleases(c, media) };
  rowQueries.set(key, task);
  try {
    const rows = await task.promise;
    check(stillCurrent(c) && sessionFor(c) === session, "LOGIN_CANCELLED", "账号已更改，请再查一次");
    temp(key, { rows }, { ttl: c.native115 === "auto" ? 5 : 0.75 });
    return rows;
  } finally {
    if (rowQueries.get(key) === task) rowQueries.delete(key);
  }
}
function nativeVideos(files, media, row, c, final = false) {
  const items = [];
  for (const f of files) {
    if (!isVideo(f.path)) continue;
    const ep = f.seriesEpisode || episodeOf(f.path);
    if (media.type === "tv" && (ep.season !== media.season || ep.episode !== media.episode)) continue;
    if (media.type === "movie" && ep.season && ep.episode) continue;
    items.push({
      file: f,
      text: tagsFor(f.name || f.path).some((t) => /^\d+P$/.test(t))
        ? f.name || f.path
        : f.path + " " + row.text,
      videoStreamBps: f.videoStreamBps,
      singleFile: true,
      fileBytes: f.size,
      exactSeconds: f.seconds,
      sizeLabel: sizeText(f.size),
    });
  }
  const rankedFiles = ranked(items, c);
  if (final && c.native115 === "auto" && items.length && !rankedFiles.length)
    fail("NO_SIZE", "匹配的视频没有有效文件大小，无法选择原画");
  return rankedFiles;
}
// Concurrent episodes may share a release, never the selected file or CDN URL.
const shareQueries = new Map();
async function selectedShare(c, row, canUnlock) {
  const key = row.route;
  const session = sessionFor(c);
  const prior = shareQueries.get(key);
  if (
    prior &&
    prior.session === session &&
    prior.pan === c.panCookie &&
    prior.mode === c.native115 &&
    prior.canUnlock === canUnlock &&
    prior.price === row.price &&
    prior.owned === row.owned
  )
    return prior.promise;
  const task = {
    session,
    pan: c.panCookie,
    mode: c.native115,
    canUnlock,
    price: row.price,
    owned: row.owned,
    promise: canUnlock ? autoShare(c, row, true) : releaseShare(c, row),
  };
  shareQueries.set(key, task);
  try {
    return await task.promise;
  } finally {
    if (shareQueries.get(key) === task) shareQueries.delete(key);
  }
}
// Save only the selected file until the first successful link. Never store a CDN URL.
async function nativeCandidate(c, media, row, budget, key, canUnlock) {
  const saved = temp(key);
  if (saved) return saved;
  const share = await selectedShare(c, row, canUnlock);
  check(stillCurrent(c), "LOGIN_CANCELLED", "账号已更改，请重新查询");
  if (!row.share || !row.owned) {
    // Preserve confirmed access across a slow 115 directory request, not the playback URL.
    row.share = share;
    if (!row.owned && canUnlock) {
      row.owned = true;
      row.locked = false;
      row.state = "已解锁";
      row.label = describe(row, c).label;
    }
    const storageKey = "tmp." + catalogKey(media);
    const catalog = get(storageKey);
    const match = catalog?.value.rows.find((item) => item.slug === row.slug);
    if (match && catalog.until > Date.now()) {
      Object.assign(match, { share, owned: row.owned, locked: row.locked, state: row.state });
      put(storageKey, catalog);
    }
  }
  budget.row = row;
  const drv = getDriver(row.driver);
  const files = await drv.scan(c, share, budget);
  const videos = nativeVideos(files, media, row, c, true);
  check(videos.length, "EPISODE", "没有匹配的正片或指定季集");
  check(stillCurrent(c), "LOGIN_CANCELLED", "账号已更改，请重新查询");
  return temp(key, { share, video: videos[0] }, { ttl: 0.75 });
}
function matchingSelection(rows, selected) {
  const current = rows.find((row) => row.slug === selected.slug);
  check(
    current &&
      current.shareBytes === selected.shareBytes &&
      current.price === selected.price &&
      (!selected.owned || current.owned),
    "STALE",
    "资源或报价已变，未提交，请重新选择",
  );
  return current;
}
async function nativeLookup(c, media) {
  const lines = [],
    issues = [];
  let rows = [];
  try {
    const selection = c._native.selection;
    if (selection) check(temp(catalogKey(media)), "STALE", "候选已过期，请重新打开影片");
    rows = await nativeRows(c, media);
    c._native.rows = rows;
    const selected = selection && matchingSelection(rows, selection);
    check(c.panCookie, "PAN_CONFIG", "RE0 已查到资源，请填 115 网页 Cookie");
    const diagnostic = !!(c._native && c._native.diagnostic);
    const primary = !diagnostic && c.allowPoints === "1" ? selected || rows[0] : null;
    const readable = rows.filter(row => row.owned || row.price === 0);
    const allowed = selected ? [selected] : primary
      ? [primary, ...readable.filter(row => row.slug !== primary.slug)]
      : readable;
    check(allowed.length, "LOCKED", "未找到已解锁或可免费读取的候选，请先检查 RE0 解锁设置");
    const pauseMs = (ms) =>
      typeof setTimeout === "function" ? new Promise((resolve) => setTimeout(resolve, ms)) : Promise.resolve();
    const limit = 1;
    const maxAttempts = selected ? 1 : Math.min(allowed.length, 5);
    const budget = { left: selected ? 8 : 10, media: media };
    const filesUsed = new Set();
    let tried = 0;
    for (const row of allowed.slice(0, maxAttempts)) {
      if (!stillCurrent(c)) return [];
      if (lines.length >= limit || budget.left <= 0) break;
      if (!selected && tried > 0) {
        if (c._native && c._native.until - Date.now() < 2500) break;
        await pauseMs(900);
      }
      tried++;
      const key = "candidate." + nativeKey(media) + "." + row.slug;
      try {
        const drv = getDriver(row.driver);
        const { share, video } = await nativeCandidate(c, media, row, budget, key, row === primary);
        if (filesUsed.has(video.file.id)) continue;
        const line = await drv.shareStream(c, share, video.file);
        line.name = compactTitle(video.file.size, row);
        line.description = compactTitle(video.file.size, row);
        filesUsed.add(video.file.id);
        check(stillCurrent(c), "LOGIN_CANCELLED", "账号已更改，请重新查询");
        const cached = temp(catalogKey(media));
        if (row.owned && cached && !cached.playable)
          temp(
            catalogKey(media),
            { rows: cached.rows, playable: true },
            { ttl: media.type === "tv" ? 60 : 5 },
          );
        lines.push(line);
        removeKey("tmp." + key);
      } catch (e) {
        if (!["BUDGET", "TIMEOUT"].includes(e.code)) removeKey("tmp." + key);
        issues.push(nativeError(e));
        // Only abort the whole loop on global/fatal errors; per-item errors (EXPIRED, NO_VIDEO, NO_LINK, TIMEOUT, SCAN_PAUSED, LIMIT, etc.) skip to the next candidate.
        if (
          !e.moduleSafe ||
          [
            "RATE",
            "LOCAL_LIMIT",
            "AUTH",
            "VERIFY",
            "DENIED",
            "BUDGET",
            "SHARE_RUNTIME",
          ].includes(e.code)
        )
          break;
      }
    }
    if (!stillCurrent(c)) return [];
    recentStatus(media, rows, lines, lines.length ? "" : issues.join(" · ").slice(0, 320), c._native);
    return lines;
  } catch (e) {
    if (stillCurrent(c)) recentStatus(media, rows, [], nativeError(e), c._native);
    return [];
  }
}
const nativeRunning = new Map();
async function nativeStreams(p, diagnostic, selection) {
  const owner = cfg(),
    media = contextMedia(p);
  const auto = owner.native115 === "auto";
  const c = Object.assign({}, owner, {
    _native: {
      media,
      owner,
      selection,
      diagnostic: !!diagnostic,
      rows: [],
      trace: [],
      until: Date.now() + 28000,
    },
  });
  // Rex may also query streams for module navigation and diagnostic cards.
  if (internalNavigation(p)) return [];

  if (!media) {
    recentStatus(
      { title: "详情页" },
      [],
      [],
      "[CONTEXT] Rex 未传有效的媒体类型或 TMDB 编号。请搜「RE0检测」",
    );
    return [];
  }
  if (media.type === "tv" && !(media.season && media.episode)) {
    recentStatus(media, [], [], "[EPISODE] 请选择具体季和集，未发起线路查询", c._native);
    return [];
  }
  try {
    if (c.panCookie) {
      checkService("115");
      localPermit("link", 12, "原画取链", false);
    }
  } catch (e) {
    if (stillCurrent(c)) recentStatus(media, [], [], nativeError(e), c._native);
    return [];
  }
  if (!sessionFor(c)) {
    recentStatus(media, [], [], "[RE0_CONFIG] 请在模块设置中填写 RE0 Cookie");
    return [];
  }
  // A manually selected version must never receive the automatic request's result.
  const key = JSON.stringify([
    nativeKey(media),
    selection?.slug,
    selection?.shareBytes,
    selection?.price,
    selection?.owned,
  ]);
  const active = nativeRunning.get(key);
  if (
    active &&
    active.mode === c.native115 &&
    active.diagnostic === !!diagnostic &&
    active.owner === sessionFor(c) &&
    active.pan === c.panCookie
  ) {
    if (selection) {
      const cached = temp(catalogKey(media));
      check(cached, "STALE", "候选已过期，请重新打开影片");
      matchingSelection(rankReleases(c, media, cached.rows), selection);
    }
    return active.promise;
  }
  recentStatus(media, [], [], "正在查询，稍后再搜「RE0资源」看结果");
  const pending = {
    diagnostic: !!diagnostic,
    mode: c.native115,
    owner: sessionFor(c),
    pan: c.panCookie,
    promise: nativeLookup(c, media),
  };
  nativeRunning.set(key, pending);
  try {
    return await pending.promise;
  } finally {
    if (nativeRunning.get(key) === pending) nativeRunning.delete(key);
  }
}
function currentNotice(last) {
  const pauses = ["RE0", "115"]
    .map((service) =>
      get("verify." + service)
        ? "[VERIFY] " + service + " 需在官网完成验证，再搜「" + service + "登录」"
        : servicePause(service),
    )
    .filter(Boolean);
  if (pauses.length) return pauses.join(" · ");
  if (/^\[(?:RATE|DENIED|VERIFY)\]/.test(last?.reason || "")) return "上次暂停已结束，尚未重新联网核验";
  if (last?.reason.startsWith("[WAIT]") && last.at && Date.now() - last.at > 6500)
    return (
      "[未完成] " +
      last.reason.slice(6).trim() +
      " 未收到完成记录" +
      (last.total && temp(catalogKey(last.media)) ? "，可从「RE0资源」继续" : "")
    );
  return last?.reason || "";
}
function nativeSummary(last, total) {
  const message = currentNotice(last);
  const code = (message.match(/^\[[A-Z_0-9]+\]/) || [""])[0];
  return legacyNotice(
    "native",
    (code ? code + " " : "") +
      last.media.title +
      " · 115 候选 " +
      (total ?? "未确认") +
      " · 原画 " +
      last.lines,
    message || "已取得线路，未转存。",
  );
}
async function resourceSearch(p, c, q) {
  const page = Number(p.page || 1);
  check(Number.isInteger(page) && page > 0 && page <= 500, "PAGE", "页码无效");
  let media, summary, rows;
  if (q === "RE0资源" || q === "RE0线路") {
    const last = temp("nativeLast");
    if (!last)
      return page === 1
        ? [
            legacyNotice(
              "native",
              "未收到最近的影片请求",
              "请检查是否启用 RE0 资源模块。也可搜索「RE0 片名」或「RE0电影299534」",
            ),
          ]
        : [];
    summary = nativeSummary(last, last.total);
    if (q === "RE0线路" || !last.total) return page === 1 ? [summary] : [];
    media = last.media;
    const cache = temp(catalogKey(media));
    if (!cache)
      return page === 1
        ? [legacyNotice("native", media.title + " · 候选缓存已过期", "未联网。选择具体影片或剧集后再查询。")]
        : [];
    rows = rankReleases(c, media, cache.rows);
  } else {
    const match = /^RE0\s*(电影|剧集)\s*([1-9]\d{0,9})(?:\s*S(\d{1,3})E(\d{1,4}))?$/i.exec(q);
    if (match)
      media = {
        type: match[1] === "电影" ? "movie" : "tv",
        id: Number(match[2]),
        season: Number(match[3] || 0),
        episode: Number(match[4] || 0),
        title: "TMDB " + match[2],
        poster: "",
      };
    else {
      check(/^RE0\s+/i.test(q), "QUERY", "格式为 RE0 片名 或 RE0电影加 TMDB 编号");
      const choices = await searchCatalog(Object.assign({}, p, { keyword: q.replace(/^RE0\s+/i, "") }));
      if (choices.length !== 1 || page !== 1) return choices;
      media = temp(choices[0].link);
    }
    rows = await nativeRows(c, media);
  }
  const pageSize = 10;
  const items = releaseCards(media, rows.slice((page - 1) * pageSize, page * pageSize), c);
  if (summary && page === 1) items.unshift(summary);
  return items;
}

// Rex 0.0.6 的详情只接收 link。用普通入口获得的全局参数同步模块私有设置。
function syncLegacy(p) {
  p = p || {};
  if (!WidgetMetadata.globalParams.some((x) => Object.prototype.hasOwnProperty.call(p, x.name))) return cfg();
  const prior = cfg();
  const supplied = (key) => Object.prototype.hasOwnProperty.call(p, key);
  // Playback calls can omit inputs. Missing is distinct from an explicitly cleared field.
  if (
    (prior.reCookie || prior.panCookie) &&
    !["reCookie", "panCookie", "allowPoints", "sortBy"].some(supplied)
  )
    return prior;
  var merged = Object.assign({}, prior, p);
  var c = configFrom(merged);
  if (JSON.stringify(c) !== JSON.stringify(cfg())) {
    clearTemp();
    put("settings", c);
  }
  return c;
}
function legacyNotice(id, title, description) {
  var entry = card("notice." + id, title, { subtitle: description, description: description });
  temp(entry.id, entry, { ttl: 10 });
  return entry;
}
// Never return a native error's text. It may include a URL or a request header.
function statusNotice() {
  return legacyNotice(
    "status",
    loginStatus(),
    "本机状态 · 未发送请求。重新打开或搜索「RE0状态」查看最新结果",
  );
}
function diagnosticFailure(error) {
  if (error && error.code === "LOGIN_PENDING") return statusNotice();
  if (!error || !error.moduleSafe || !/^[A-Z0-9_]+$/.test(error.code || "")) throw error;
  return legacyNotice(
    "error",
    error.message,
    "未扣分、未转存。用「RE0预检」检查登录页，用「RE0登录」验证账号。",
  );
}
async function checkPublicNetwork() {
  var first = await rePage({}, "/tmdb/movie/157336", true);
  var path = detailRoute(first);
  var detail = path ? await rePage({}, path, true) : first;
  var summary = "作品入口 " + first.statusCode + (path ? " · 资源详情 " + detail.statusCode : "");
  var state = "匿名页面可读取分组";
  try {
    readGroups(detail.data);
  } catch (error) {
    if (!["RE0_ERROR", "NO_115", "NO_RESOURCES", "AUTH", "INVALID"].includes(error.code)) throw error;
    state = "匿名分组 " + error.code;
  }
  return legacyNotice(
    "network",
    "RE0 网络可达 · " + summary,
    state + "。未发送账号信息。请再搜索「RE0搜索」核验已登录资源。",
  );
}
async function search(p) {
  p = p || {};
  const rawKw = p.keyword != null && String(p.keyword).trim() !== ""
    ? p.keyword
    : p.query != null && String(p.query).trim() !== ""
      ? p.query
      : p.q != null && String(p.q).trim() !== ""
        ? p.q
        : p.text != null ? p.text : "";
  const cmd = String(rawKw || "")
    .trim()
    .replace(/^re0\s*(线路|资源|检测|自检|登录|预检|退出|搜索|状态|网络|清缓存)$/i, function (_, s) { return "RE0" + s; });
  if (cmd === "RE0线路") return Number(p.page || 1) === 1 ? nativeReport() : [];
  // Report configuration errors as cards rather than letting Rex discard the whole search.
  if (cmd !== "RE0网络") {
    try {
      syncLegacy(p);
    } catch (e) {
      return [diagnosticFailure(e)];
    }
  }
  return searchCompat(Object.assign({}, p, { keyword: cmd }));
}
async function searchCompat(p) {
  if (String(p.keyword || "").trim() === "RE0网络") {
    if (Number(p.page || 1) !== 1) return [];
    try {
      return [await checkPublicNetwork()];
    } catch (e) {
      return [diagnosticFailure(e)];
    }
  }

  var c = cfg(),
    q = String(p.keyword || "").trim();
  if (q === "RE0检测") {
    if (Number(p.page || 1) !== 1) return [];
    return diagnoseMovie(p);
  }
  if (q === "RE0资源" || /^RE0(?:\s+|电影\d|剧集\d)/i.test(q)) {
    try {
      return await resourceSearch(p, c, q);
    } catch (e) {
      return [diagnosticFailure(e)];
    }
  }
  if (/^确认转存/.test(q)) return [];
  var commands = {
    RE0自检: "runtime",
    RE0登录: "re",
    RE0搜索: "groups",
    "115登录": "pan",
    RE0清除本机凭据: "forget",
    RE0清缓存: "clear",
  };
  if (q === "RE0状态") return Number(p.page || 1) === 1 ? [statusNotice()] : [];
  if (
    q &&
    Object.keys(commands)
      .concat(["RE0状态", "RE0资源", "RE0线路", "RE0检测"])
      .some((x) => x.length > q.length && x.startsWith(q))
  ) {
    if (q.length < 3 || q === "115") return searchCatalog(p);
    return [];
  }
  if (Object.prototype.hasOwnProperty.call(commands, q)) {
    if (Number(p.page || 1) !== 1) return [];
    var op = commands[q];
    var res;
    try {
      res = await settings(Object.assign({}, c, { actionId: op }));
    } catch (e) {
      return [diagnosticFailure(e)];
    }
    return [
      legacyNotice(
        op,
        q +
          " · " +
          (op === "runtime" ? "兼容版已加载 · " + WidgetMetadata.version + " · " + res.message : res.message),
        res.message,
      ),
    ];
  }
  try {
    return await searchCatalog(p);
  } catch (e) {
    return [diagnosticFailure(e)];
  }
}
async function selectedFileLine(selection) {
  const c = cfg();
  const line = await shareOriginal(c, selection.data.share, selection.file);
  line.name = compactTitle(selection.file.size, selection.data.row || {});
  line.description = line.name;
  check(stillCurrent(c), "LOGIN_CANCELLED", "账号已更改，请重新查询");
  return line;
}
function selectedReleaseMedia(media, p = {}) {
  return {
    ...media,
    tmdbId: String(media.id),
    seriesName: media.title,
    season: media.season || p.season,
    episode: media.episode || p.episode,
  };
}
async function loadDetail(link) {
  var id = String(link);
  if (/^notice\.[a-z]+$/.test(id)) {
    var notice = id === "notice.status" ? statusNotice() : id === "notice.trace" ? lineStatus() : temp(id);
    check(notice, "STALE", "诊断结果已过期，请重新搜索");
    const detail = { type: "detail", id: id, title: notice.title, description: notice.description };
    if (id === "notice.trace") detail.relatedItems = lastSelection();
    return detail;
  }
  check(!id.startsWith("approve."), "STALE", "该版本不支持转存");
  if (id.startsWith("pick.")) {
    const sel = picked(id);
    try {
      const line = await selectedFileLine(sel);
      const detail = {
        id,
        type: "detail",
        title: line.name,
        description: line.description,
        videoUrl: line.url,
        customHeaders: line.customHeaders,
        playerType: line.playerType,
      };
      if (sel.data.media?.type === "tv") {
        const episode = sel.file.seriesEpisode || episodeOf(sel.file.path);
        detail.season = episode.season || undefined;
        detail.episode = episode.episode || undefined;
        detail.episodeItems = seriesEpisodes(
          fileCards(sel.scope.slice(5), sel.data.media, sel.data.files, sel.data.share, cfg()),
        );
      }
      return detail;
    } catch (e) {
      return { id, type: "detail", title: nativeError(e), description: "分享取链未完成。" };
    }
  }
  var item;
  try {
    if (id.startsWith("release.")) {
      const selected = temp(id);
      check(selected, "STALE", "候选已过期，请重新打开影片");
      const { media, row } = selected;
      if (media.type === "movie" || (media.season && media.episode)) {
        const [line] = await nativeStreams(selectedReleaseMedia(media), false, row);
        if (!line) {
          const note = lineStatus();
          return {
            id,
            type: "detail",
            title: media.title,
            posterPath: media.poster,
            description: note.description,
            relatedItems: cachedReleaseCards(media, cfg()).filter((card) => card.id !== id),
          };
        }
        let episodes;
        let description = line.description;
        if (media.type === "tv") {
          try {
            episodes = await mediaDetail(id, true);
          } catch (e) {
            if (e.moduleSafe) description += " · " + nativeError(e);
            else throw e;
          }
        }
        return {
          ...episodes,
          id,
          type: "detail",
          title: line.name,
          posterPath: media.poster,
          mediaType: media.type,
          description: episodes?.description ? description + " · " + episodes.description : description,
          videoUrl: line.url,
          playerType: line.playerType,
          customHeaders: line.customHeaders,
        };
      } else {
        // Listing an individually selected release uses the same points setting as playback.
        const c = cfg();
        if (!row.owned && row.price !== 0) {
          const share = await autoShare(c, row, true);
          row.share = share;
          row.owned = true;
          row.locked = false;
          row.state = "已解锁";
          temp(id, { media, row }, c);
        }
      }
    }
    item = await mediaDetail(link, true);
  } catch (error) {
    if (!id.startsWith("media.") && !id.startsWith("release.")) throw error;
    var notice = diagnosticFailure(error);
    return { id: id, type: "detail", title: notice.title, description: notice.description };
  }
  return item;
}
async function loadResource(p) {
  const id = String(p.link || p.id || "");
  if (/^(?:notice|approve)\./.test(id)) return [];
  let media;
  try {
    const c = syncLegacy(p);
    if (id.startsWith("pick.")) {
      const selected = picked(id);
      media = selected.data.media;
      return [await selectedFileLine(selected)];
    }
    if (id.startsWith("release.")) {
      const selected = temp(id);
      check(selected, "STALE", "候选已过期，请重新打开影片");
      media = selectedReleaseMedia(selected.media, p);
      return await nativeStreams(media, false, selected.row);
    }
    return await nativeStreams(p);
  } catch (e) {
    recentStatus(media || contextMedia(p) || { title: "详情页" }, [], [], nativeError(e));
    return [];
  }
}

async function latestResources(p) {
  return search(Object.assign({}, p, { keyword: "RE0资源" }));
}

function cachedReleaseCards(media, c) {
  const cache = temp(catalogKey(media));
  if (!cache) return [];
  try {
    return releaseCards(media, rankReleases(c, media, cache.rows).slice(0, 10), c);
  } catch (e) {
    if (e.code === "EPISODE" || e.code === "FILTER" || e.code === "NO_SIZE") return [];
    throw e;
  }
}
function lastSelection() {
  const c = cfg(),
    last = temp("nativeLast");
  return last?.media?.id ? cachedReleaseCards(last.media, c) : [];
}
async function nativeReport() {
  return [lineStatus(), ...lastSelection()];
}
function lineStatus() {
  const last = temp("nativeLast");
  const message = currentNotice(last);
  if (!last && !message)
    return legacyNotice(
      "trace",
      "RE0 " + WidgetMetadata.version + " · 未收到最近的影片请求",
      "在 Rex 中启用 RE0 资源入口。搜「RE0检测」可直接测试《复仇者联盟4》。",
    );
  const msg = message || "已返回可用原画地址";
  const info = last
    ? last.media.title + " · 115 候选 " + (last.total ?? "未确认") + " · 原画 " + last.lines
    : "本机状态";

  return legacyNotice(
    "trace",
    msg.slice(0, 85) + " · " + info,
    [info, msg, ...(last?.trace || []), "v" + WidgetMetadata.version].join("\n"),
  );
}
async function diagnoseMovie(p) {
  const last = temp("nativeLast");
  const m =
    last && last.media && last.media.id
      ? last.media
      : { type: "movie", id: 299534, title: "复仇者联盟4", season: 0, episode: 0 };
  await nativeStreams(
    Object.assign({}, p, {
      id: String(m.id),
      type: m.type,
      tmdbId: String(m.id),
      link: "",
      seriesName: m.title,
      season: m.season,
      episode: m.episode,
    }),
    true,
  );
  const report = lineStatus(),
    cache = temp(catalogKey(m));
  if (!cache || !cache.rows || !cache.rows.length) return [report];
  const c = cfg();
  try {
    return [report].concat(releaseCards(m, rankReleases(c, m, cache.rows).slice(0, 10), c));
  } catch (e) {
    if (e.code === "FILTER" || e.code === "NO_SIZE" || e.code === "EPISODE") return [report];
    throw e;
  }
}
