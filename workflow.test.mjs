import test from 'node:test';
import assert from 'node:assert/strict';
import {metadata} from './public/metadata.js';
import {sendVideo} from './public/youtube.js';

const session = 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=test';
const id = 'abcDEF_1234';
const respond = (status,data={},headers={})=>({status,data,header:name=>headers[name]});
const seed = ()=>({file:new Blob([new Uint8Array(11)]),cover:new Blob(['image'],{type:'image/png'}),
  settings:{snippet:{title:'Tập thử'},status:{privacyStatus:'public',containsSyntheticMedia:true},
    playlists:['playlist-id'],notify:true},playlistsDone:new Set()});

test('nhập tiêu đề, mô tả và thẻ đúng định dạng Short',()=>{
  const text = ['# Tập','## Tiêu đề','- Bản ngang · **Ngang**','- Short · **Dọc #Shorts**',
    '## Mô tả Short để dán','```text','Nội dung dọc','[dán liên kết bản ngang sau khi đăng]','```','## Thẻ','phim, khoa học'].join('\r\n');
  assert.deepEqual(metadata(text,true,''),{title:'Dọc #Shorts',description:'Nội dung dọc',tags:['phim','khoa học']});
});

test('khôi phục đoạn tải rồi gắn bìa, danh sách phát và công khai đúng thứ tự',async ()=>{
  const job=seed();
  const calls=[];
  const request=async(url,options={})=>{
    if (url===session) {
      const range=options.headers['Content-Range'];
      calls.push(range);
      if (range==='bytes 0-10/11') throw Error('Mất mạng');
      if (range==='bytes */11') return respond(308,{}, {Range:'bytes=0-3'});
      assert.equal(range,'bytes 4-10/11');
      assert.equal(options.body.size,7);
      return respond(201,{id});
    }
    const route = new URL(url);
    calls.push(route.pathname + ' ' + (options.method || 'GET'));
    if (route.searchParams.has('notifySubscribers')) {
      assert.deepEqual(JSON.parse(options.body).status,{privacyStatus:'private',containsSyntheticMedia:true});
      return respond(200,{}, {Location:session});
    }
    if (options.method==='PUT') return respond(200,{status:JSON.parse(options.body).status});
    if (route.pathname.endsWith('/videos')) return respond(200,{items:[{status:{privacyStatus:'private'}}]});
    return respond(200,{items:[]});
  };
  await assert.rejects(sendVideo(job,request,()=>{}),/Mất mạng/);
  await sendVideo(job,request,()=>{});
  assert.equal(job.videoId,id);
  assert.deepEqual(calls,[
    '/upload/youtube/v3/videos POST','bytes 0-10/11','bytes */11','bytes 4-10/11',
    '/upload/youtube/v3/thumbnails/set POST','/youtube/v3/playlistItems GET','/youtube/v3/playlistItems POST',
    '/youtube/v3/videos GET','/youtube/v3/videos PUT'
  ]);
});

test('đọc toàn bộ các trang của kênh và xếp thời gian giảm dần',async ()=>{
  const {readChannelVideos}=await import('./public/channel-videos.js');
  const channel={id:'channel-a'};
  const dates={public:'2026-12-05T06:00:00Z',private:'2026-12-18T07:00:00Z',
    future:'2026-12-01T12:00:00Z',missing:'2026-12-15T10:00:00Z'};
  const video=(id,privacyStatus,when,publishAt)=>({id,snippet:{
    channelId:channel.id,title:id,publishedAt:when},status:{privacyStatus,publishAt}});
  const pages=[];
  const request=async url=>{
    const path=new URL(url);
    const params=path.searchParams;
    if(path.pathname.endsWith('/channels')) return {data:{items:[
      {id:'channel-b',contentDetails:{relatedPlaylists:{uploads:'other'}}},
      {id:channel.id,contentDetails:{relatedPlaylists:{uploads:'correct'}}}
    ]}};
    if(path.pathname.endsWith('/playlistItems')) {
      assert.equal(params.get('playlistId'),'correct');
      const previous=params.get('pageToken');
      pages.push(previous);
      const ids=previous ? ['future','private','missing'] : ['public','private'];
      return {data:{items:ids.map(videoId=>({contentDetails:{videoId},snippet:{publishedAt:dates[videoId]}})),
        nextPageToken:previous ? undefined : 'next'}};
    }
    const ids=params.get('id').split(',');
    if(ids.includes('future')) {
      assert.ok(!ids.includes('private'));
      return {data:{items:[video('future','private',dates.future,'2027-01-03T12:00:00Z')]}};
    }
    return {data:{items:[video('public','public','2026-12-20T08:00:00Z'),video('private','private',dates.private)]}};
  };
  const result=await readChannelVideos(channel,request,undefined,Date.parse('2026-12-16'));
  assert.deepEqual(pages,[null,'next']);
  assert.deepEqual(result.videos.map(item=>[item.id,item.dateType]),[
    ['future','Hẹn công khai'],['public','Đã công khai'],['private','Đã tải lên']
  ]);
  assert.equal(result.missing,1);
});
