const apiRoot = 'https://www.googleapis.com/youtube/v3/';
const uploadRoot = 'https://www.googleapis.com/upload/youtube/v3/';
const chunkSize = 8 * 1024 * 1024;

export function googleRequest(accessToken, url, options = {}) {
  return new Promise((resolve,reject) => {
    const xhr = new XMLHttpRequest();
    const {method = 'GET', body, headers = {}, progress, signal} = options;
    if (signal?.aborted) return reject(signal.reason);
    const abort = () => xhr.abort();
    signal?.addEventListener('abort',abort,{once:true});
    xhr.onloadend = () => signal?.removeEventListener('abort',abort);
    xhr.onabort = () => reject(signal?.reason || Error('Yêu cầu đã dừng.'));
    xhr.open(method,url);
    xhr.setRequestHeader('Authorization','Bearer ' + accessToken);
    for (const [name,value] of Object.entries(headers)) xhr.setRequestHeader(name,value);
    if (progress) xhr.upload.onprogress = event => progress(event.loaded);
    xhr.onload = () => {
      let data;
      try { data = JSON.parse(xhr.responseText); } catch { data = {}; }
      if (xhr.status === 308 || (xhr.status >= 200 && xhr.status < 300)) {
        resolve({status:xhr.status,data,header:name=>xhr.getResponseHeader(name)});
      } else {
        reject(Object.assign(Error(data.error?.message || `YouTube trả về HTTP ${xhr.status}.`),{status:xhr.status}));
      }
    };
    xhr.onerror = () => reject(Error('Mất kết nối với YouTube. Bạn có thể tiếp tục trong tab này.'));
    xhr.send(body ?? null);
  });
}

export function endpoint(resource, params, upload = false) {
  const url = new URL(resource,upload ? uploadRoot : apiRoot);
  url.search = new URLSearchParams(params);
  return url.href;
}
const json = value => ({headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});

function allowedSession(value) {
  if (!value) throw Error('YouTube chưa trả địa chỉ phiên tải.');
  const url = new URL(value);
  if (!['https://www.googleapis.com','https://youtube.googleapis.com'].includes(url.origin) ||
      url.pathname !== '/upload/youtube/v3/videos' || url.username || url.password) {
    throw Error('Địa chỉ phiên tải YouTube không hợp lệ.');
  }
  return url.href;
}

function nextByte(response) {
  const range = response.header('Range');
  if (!range) return 0;
  const match = range.match(/^bytes=0-(\d+)$/);
  if (!match) throw Error('YouTube trả tiến độ tải lên không hợp lệ.');
  return Number(match[1]) + 1;
}

export async function sendVideo(job, request, progress) {
  const {file,settings} = job;
  if (!job.videoId) {
    let reply;
    let position = 0;
    if (job.session) {
      reply = await request(job.session,{method:'PUT',headers:{'Content-Range':`bytes */${file.size}`}});
      if (reply.status === 308) position = nextByte(reply);
    } else {
      const status = {...settings.status,privacyStatus:'private'};
      delete status.publishAt;
      const options = json({snippet:settings.snippet,status});
      const start = await request(endpoint('videos',{
        uploadType:'resumable',part:'snippet,status',notifySubscribers:String(settings.notify)
      },true),{...options,method:'POST',headers:{...options.headers,
        'X-Upload-Content-Length':String(file.size),'X-Upload-Content-Type':'video/mp4'}});
      job.session = allowedSession(start.header('Location'));
    }
    while ((!reply || reply.status === 308) && position < file.size) {
      const end = Math.min(position + chunkSize,file.size);
      reply = await request(job.session,{method:'PUT',body:file.slice(position,end),headers:{
        'Content-Type':'video/mp4','Content-Range':`bytes ${position}-${end-1}/${file.size}`
      },progress:loaded=>progress('Đang tải video riêng tư',position+loaded)});
      if (reply.status !== 308) break;
      const next = nextByte(reply);
      if (next <= position || next > end) throw Error('YouTube chưa xác nhận đoạn vừa tải. Bấm Tiếp tục.');
      position = next;
    }
    if (!/^[\w-]{11}$/.test(reply?.data?.id || '')) throw Error('YouTube chưa xác nhận mã video. Kiểm tra YouTube Studio trước khi thử lại.');
    job.videoId = reply.data.id;
  }
  const videoId = job.videoId;
  progress('Đang lưu ảnh bìa và danh sách phát',file.size);
  if (job.cover && !job.coverDone && !job.skipCover) {
    try {
      await request(endpoint('thumbnails/set',{videoId,uploadType:'media'},true),
        {method:'POST',body:job.cover,headers:{'Content-Type':job.cover.type}});
    } catch (error) {
      job.coverFailed = true;
      throw error;
    }
    job.coverDone = true;
  }
  for (const playlistId of settings.playlists) {
    if (job.playlistsDone.has(playlistId)) continue;
    const {data} = await request(endpoint('playlistItems',{part:'id',playlistId,videoId,maxResults:1}));
    if (!data.items?.length) {
      await request(endpoint('playlistItems',{part:'snippet'}),{method:'POST',...json({
        snippet:{playlistId,resourceId:{kind:'youtube#video',videoId}}
      })});
    }
    job.playlistsDone.add(playlistId);
  }
  const {status} = settings;
  if (status.privacyStatus !== 'private' || status.publishAt) {
    const {data} = await request(endpoint('videos',{part:'status',id:videoId}));
    const current = data.items?.[0]?.status;
    const scheduled = status.publishAt && Date.parse(current?.publishAt) === Date.parse(status.publishAt);
    const alreadyPublished = status.publishAt && job.publishRequested && current?.privacyStatus === 'public' &&
      Date.parse(status.publishAt) <= Date.now();
    if (!alreadyPublished && (current?.privacyStatus !== status.privacyStatus || (status.publishAt && !scheduled))) {
      if (status.publishAt && Date.parse(status.publishAt) <= Date.now()) throw Error('Giờ công khai đã qua. Chỉnh lịch trong YouTube Studio.');
      job.publishRequested = true;
      const updated = await request(endpoint('videos',{part:'status'}),{method:'PUT',...json({id:videoId,status})});
      if (updated.data.status?.privacyStatus !== status.privacyStatus ||
          (status.publishAt && Date.parse(updated.data.status?.publishAt) !== Date.parse(status.publishAt))) {
        throw Error('YouTube chưa áp dụng quyền riêng tư hoặc lịch đã chọn. Kiểm tra trong Studio.');
      }
    }
  }
}
