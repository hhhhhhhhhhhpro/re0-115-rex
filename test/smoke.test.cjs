const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const test = require("node:test");
const vm = require("node:vm");

const source = readFileSync("src/RE0-115.rex.js", "utf8");
const rows = [{
  website: "115", slug: "ready-fixture", remark: "Fixture S01", share_size: "20 GiB", is_unlocked: true,
  unlock_points: 0, link: "https://115.com/s/fixture?password=a123",
}];
const locked = {...rows[0], slug:"locked-fixture", share_size:"40 GiB", is_unlocked:false, unlock_points:8};
delete locked.link;
const directory = {state:true,data:{list:[
  {fid:"10",n:"Fixture.S01E01.mkv",s:150000000},
  {fid:"11",n:"Fixture.S01E02.mkv",s:150000000},
]}};
const ok = data => ({statusCode:200,headers:{},data});
const settings = {reCookie:"token=fake",panCookie:"fake",sortBy:"size"};

function fixture(candidates = [locked, ...rows]) {
  const memory = new Map();
  const requests = [];
  const ctx = {
    Widget: {
      storage:{get:k=>memory.get(k),set:(k,v)=>memory.set(k,v),remove:k=>memory.delete(k),keys:()=>[...memory.keys()]},
      tmdb:{get:async()=>({results:[{id:56,name:"Fixture",media_type:"tv"}]})},
      http:{request:async o=>{
        const u=new URL(o.url);
        requests.push([o.method,u.hostname,u.pathname]);
        assert.equal(o.method,"GET");
        if(u.origin==="https://re0.me" && u.pathname==="/tmdb/tv/56")
          return ok(JSON.stringify({groupData:{list:candidates}}));
        if(u.origin==="https://webapi.115.com" && u.pathname==="/share/snap") return ok(directory);
        if(u.origin==="https://webapi.115.com" && u.pathname==="/share/downurl")
          return ok({state:true,data:{fid:o.params.file_id,fs:150000000,url:{url:"https://files.115.com/"+o.params.file_id+".mkv"}}});
        throw new Error("Unexpected request");
      }},
    },
  };
  vm.runInNewContext(source,ctx);
  return {ctx,requests};
}

test("a fresh module has empty cookie defaults and points disabled", () => {
  const {ctx,requests}=fixture();
  const m=ctx.WidgetMetadata;
  assert.equal(m.version,"0.2.3");
  assert.equal(ctx.configFrom({}).allowPoints,"0");
  assert.equal(ctx.configFrom({}).reCookie,"");
  assert.equal(ctx.configFrom({}).panCookie,"");
  assert.equal(requests.length,0);
});

test("automatic playback skips a higher-ranked locked entry with points disabled", async()=>{
  const {ctx,requests}=fixture();
  const lines=await ctx.loadResource({...settings,tmdbId:"56",type:"tv",season:"1",episode:"2"});
  assert.equal(lines.length,1);
  assert.equal(lines[0].url,"https://files.115.com/11.mkv");
  assert.deepEqual(requests.map(x=>x[2]),["/tmdb/tv/56","/share/snap","/share/downurl"]);
});

test("candidate clicks and episode clicks use the share directly", async()=>{
  const {ctx,requests}=fixture();
  const [item]=await ctx.search({...settings,keyword:"Fixture"});
  const info=await ctx.loadDetail(item.link);
  assert.equal(info.relatedItems.length,2);
  const share=await ctx.loadDetail(info.relatedItems[1].link);
  assert.equal(share.episodeItems.length,2);
  const playback=await ctx.loadDetail(share.episodeItems[1].link);
  assert.equal(playback.videoUrl,"https://files.115.com/11.mkv");
  assert.equal(playback.episodeItems.length,2);
  const [line]=await ctx.loadResource({link:share.episodeItems[0].link});
  assert.equal(line.url,"https://files.115.com/10.mkv");
  assert.ok(requests.every(x=>x[0]==="GET"));
  assert.equal(requests.filter(x=>x[2]==="/share/downurl").length,2);
});

test("manually opening a priced candidate cannot spend while points are disabled", async()=>{
  const {ctx,requests}=fixture();
  await ctx.search({...settings,keyword:"RE0自检"});
  const info=await ctx.loadDetail("media.tv.56.1.2");
  const [item]=info.relatedItems;
  const result=await ctx.loadResource({link:item.link});
  assert.equal(result.length,0);
  assert.deepEqual(requests.map(x=>x[2]),["/tmdb/tv/56"]);
});

test("the 115 driver rejects any path outside its read-only API list", async()=>{
  const {ctx,requests}=fixture();
  await assert.rejects(ctx.drive(ctx.configFrom(settings), "/share/receive", {}), {code:"DRIVE"});
  assert.equal(requests.length,0);
});
