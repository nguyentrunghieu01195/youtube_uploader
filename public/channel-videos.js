import {endpoint} from './youtube.js';

export async function readChannelVideos(connection, request, signal, now = Date.now()) {
  const send = (resource,params) => {
    signal?.throwIfAborted();
    return request(endpoint(resource,params),{signal});
  };
  const {data:{items:channels = []}} = await send('channels',{
    mine:'true',part:'contentDetails',fields:'items(id,contentDetails(relatedPlaylists(uploads)))'
  });
  const uploads = channels.find(item=>item.id===connection.id)?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) throw Error('YouTube chưa trả danh sách tải lên cho kênh đã chọn.');

  const seen = new Set();
  const videos = [];
  let pageToken;
  do {
    const {data:page} = await send('playlistItems',{
      part:'snippet,contentDetails',playlistId:uploads,maxResults:50,
      fields:'nextPageToken,items(snippet(publishedAt),contentDetails(videoId))',
      ...(pageToken ? {pageToken} : {})
    });
    const dates = new Map();
    for (const item of page.items || []) {
      const id = item.contentDetails?.videoId;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      dates.set(id,item.snippet?.publishedAt);
    }
    if (dates.size) {
      const {data:details} = await send('videos',{
        part:'snippet,status',id:[...dates.keys()].join(','),
        fields:'items(id,snippet(channelId,title,publishedAt),status(privacyStatus,publishAt))'
      });
      for (const item of details.items || []) {
        if (!dates.has(item.id) || item.snippet?.channelId !== connection.id) continue;
        const privacy = item.status?.privacyStatus;
        const scheduled = privacy === 'private' && Date.parse(item.status.publishAt) > now;
        const date = scheduled ? item.status.publishAt :
          privacy === 'public' ? item.snippet.publishedAt || dates.get(item.id) :
          dates.get(item.id) || item.snippet.publishedAt;
        videos.push({id:item.id,title:item.snippet.title,privacy,scheduled,date,
          dateType:scheduled ? 'Hẹn công khai' : privacy === 'public' ? 'Đã công khai' : 'Đã tải lên'});
      }
    }
    pageToken = page.nextPageToken;
  } while (pageToken);
  videos.sort((a,b)=>(Date.parse(b.date)||0)-(Date.parse(a.date)||0)||a.id.localeCompare(b.id));
  return {videos,missing:seen.size-videos.length};
}
