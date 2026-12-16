import {clientId} from './config.js';
import {readChannelVideos} from './channel-videos.js';
import {metadata} from './metadata.js';
import {endpoint,googleRequest,sendVideo} from './youtube.js';

const el = id => document.getElementById(id);
const form = el('upload');
const field = name => form.elements.namedItem(name);
const localeDate = date => new Date(date).toLocaleString('vi-VN');
const labels = {private:'Riêng tư',public:'Công khai',unlisted:'Không công khai'};
const scope = 'https://www.googleapis.com/auth/youtube.force-ssl';
const channels = new Map();
let channel;
let connecting = false;
let loadingOptions = false;
let listRequest;
let channelList = [];
let listPage = 0;
const pageSize = 20;
let job;
let busy = false;
let coverUrl;
let validatedCover;
let importRevision = 0;

function say(text) {
  el('message').textContent = text;
}
function controls() {
  const locked = busy || Boolean(job && !job.complete);
  el('channel').disabled = locked || connecting || channels.size === 0;
  el('connect').disabled = busy || connecting || !clientId;
  el('connect').textContent = locked ? 'Kết nối lại kênh đang tải' : 'Kết nối thêm kênh';
  el('submit').disabled = busy || connecting || loadingOptions || !channel || Boolean(job && !job.complete);
  el('retry').hidden = busy || connecting || !job || job.complete || !channel;
  el('skip').hidden = el('retry').hidden || !job?.coverFailed || job.coverDone || job.skipCover;
}

function api(connection,url,options) {
  if (Date.now() >= connection.expires) throw Error('Phiên Google đã hết hạn. Kết nối lại đúng kênh.');
  return googleRequest(connection.accessToken,url,options);
}

function channelNotice(text) {
  el('channel-status').textContent = text;
}

async function loadCategories(connection) {
  if (field('category').options.length > 1) return;
  try {
    const {data} = await api(connection,endpoint('videoCategories',{part:'snippet',regionCode:'VN',hl:'vi_VN'}));
    const categories = data.items.filter(item=>item.snippet.assignable);
    if (categories.length) {
      const existing = field('category').value;
      field('category').replaceChildren(...categories.map(item=>new Option(item.snippet.title,item.id,false,item.id===existing)));
    }
  } catch (error) {
    if (channel === connection) say(error.message);
  }
}

async function loadPlaylists(connection) {
  const boxes = el('playlists');
  boxes.textContent = 'Đang lấy danh sách phát…';
  try {
    const results = [];
    let pageToken;
    do {
      const {data} = await api(connection,endpoint('playlists',{
        part:'snippet',mine:'true',maxResults:50,...(pageToken ? {pageToken} : {})
      }));
      if (channel !== connection) return;
      results.push(...(data.items || []));
      pageToken = data.nextPageToken;
    } while (pageToken);
    boxes.replaceChildren();
    const allowed = new Set();
    for (const entry of results) {
      const label = document.createElement('label');
      label.className = 'check';
      const input = document.createElement('input');
      input.name = 'playlist';
      input.type = 'checkbox';
      input.value = entry.id;
      allowed.add(entry.id);
      label.append(input,entry.snippet.title);
      boxes.append(label);
    }
    connection.playlistIds = allowed;
    if (!results.length) boxes.textContent = 'Kênh chưa có danh sách phát.';
  } catch (error) {
    if (channel === connection) boxes.textContent = error.message;
  }
}

function renderChannelVideos() {
  const pages = Math.max(1,Math.ceil(channelList.length/pageSize));
  listPage = Math.min(listPage,pages-1);
  const rows = channelList.slice(listPage*pageSize,(listPage+1)*pageSize).map(video=>{
    const row = document.createElement('tr');
    const name = row.insertCell();
    const link = document.createElement('a');
    link.href = 'https://studio.youtube.com/video/' + encodeURIComponent(video.id) + '/edit';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = video.title;
    name.append(link);
    const date = row.insertCell();
    if (Number.isFinite(Date.parse(video.date))) {
      const time = document.createElement('time');
      time.dateTime = video.date;
      time.textContent = localeDate(video.date);
      date.append(time);
      const label = document.createElement('small');
      label.textContent = video.dateType;
      date.append(label);
    } else {
      date.textContent = '—';
    }
    row.insertCell().textContent = video.scheduled ? 'Đã hẹn công khai' : labels[video.privacy] || 'Chưa rõ';
    return row;
  });
  el('channel-videos-rows').replaceChildren(...rows);
  el('channel-videos-prev').disabled = listPage === 0;
  el('channel-videos-next').disabled = listPage+1 >= pages;
  el('channel-videos-page').textContent = `Trang ${listPage+1}/${pages}`;
  el('channel-videos-list').hidden = !rows.length;
}

async function loadChannelVideos() {
  listRequest?.abort();
  const connection = channel;
  el('channel-videos').hidden = el('channel-videos-link').hidden = !connection;
  el('channel-videos-list').hidden = true;
  channelList = [];
  listPage = 0;
  if (!connection) return;
  const request = new AbortController();
  listRequest = request;
  const refresh = el('channel-videos-refresh');
  const message = el('channel-videos-status');
  refresh.disabled = true;
  message.textContent = 'Đang đọc video của ' + connection.title + '…';
  try {
    const result = await readChannelVideos(connection,(url,options)=>api(connection,url,options),request.signal);
    if (request.signal.aborted) return;
    channelList = result.videos;
    message.textContent = (channelList.length ? channelList.length + ' video · Mới nhất trước' : 'Kênh chưa có video hiển thị.') +
      (result.missing ? ` · YouTube chưa trả chi tiết cho ${result.missing} video.` : '');
    renderChannelVideos();
  } catch (error) {
    if (!request.signal.aborted) message.textContent = error.message;
  } finally {
    if (!request.signal.aborted) refresh.disabled = false;
  }
}

el('channel-videos-refresh').onclick = loadChannelVideos;
el('channel-videos-prev').onclick = () => {if(listPage>0) listPage--;renderChannelVideos();};
el('channel-videos-next').onclick = () => {listPage++;renderChannelVideos();};

async function selectChannel(connection) {
  channel = connection;
  void loadChannelVideos();
  form.hidden = !channel;
  el('playlists').replaceChildren();
  loadingOptions = Boolean(connection);
  controls();
  if (!connection) {
    channelNotice('Chọn kênh nhận video để mở biểu mẫu đăng.');
    return;
  }
  channelNotice('Kênh nhận video · ' + connection.title);
  if (!job || job.complete) say('');
  try {
    await Promise.all([loadCategories(connection),loadPlaylists(connection)]);
  } finally {
    if (channel === connection) {
      loadingOptions = false;
      controls();
    }
  }
}

el('channel').onchange = () => selectChannel(channels.get(el('channel').value));
el('connect').onclick = () => {
  if (connecting || busy) return;
  if (!globalThis.google?.accounts?.oauth2) return channelNotice('Google chưa tải xong. Thử lại sau.');
  connecting = true;
  controls();
  const finish = () => {connecting = false;controls();};
  const client = google.accounts.oauth2.initTokenClient({
    client_id:clientId,scope,
    callback:async response => {
      try {
        if (response.error || !google.accounts.oauth2.hasGrantedAllScopes(response,scope)) {
          throw Error('Chưa được cấp quyền quản lý video YouTube.');
        }
        const expires = Date.now() + Number(response.expires_in) * 1000;
        if (!Number.isFinite(expires) || expires <= Date.now()) throw Error('Google chưa cấp phiên đăng nhập hợp lệ.');
        const {data} = await googleRequest(response.access_token,endpoint('channels',{part:'snippet',mine:'true'}));
        const owned = data.items || [];
        if (owned.length !== 1) throw Error('Chọn một kênh cụ thể trong cửa sổ Google rồi thử lại.');
        const own = owned[0];
        if (job && !job.complete && job.channelId !== own.id) throw Error('Kết nối lại đúng kênh đã tạo lượt tải này.');
        const connection = {id:own.id,title:own.snippet.title,accessToken:response.access_token,expires,playlistIds:new Set()};
        channels.set(own.id,connection);
        if (channel?.id === own.id) {
          if (job && !job.complete) {
            channel.accessToken = connection.accessToken;
            channel.expires = connection.expires;
            channels.set(own.id,channel);
            channelNotice('Đã kết nối lại · ' + own.snippet.title);
          } else {
            await selectChannel(connection);
          }
        } else {
          channelNotice('Đã kết nối ' + own.snippet.title + '. Chọn kênh nhận video trong danh sách.');
        }
        const picker = el('channel');
        picker.replaceChildren(new Option('Chọn kênh',''),
          ...[...channels.values()].map(item=>new Option(item.title,item.id,false,item.id === channel?.id)));
      } catch (error) { channelNotice(error.message); }
      finally { finish(); }
    },
    error_callback:()=>{
      channelNotice('Cửa sổ Google bị đóng hoặc bị chặn. Bấm kết nối để thử lại.');
      finish();
    }
  });
  try {
    client.requestAccessToken({prompt:'select_account consent'});
  } catch (error) {
    channelNotice(error.message);
    finish();
  }
};

async function importInfo() {
  const revision = ++importRevision;
  const file = field('metadata').files[0];
  if (!file) return;
  if (file.size > 512_000) throw Error('Tệp thông tin đăng vượt 512 KB.');
  const raw = await file.text();
  if (revision !== importRevision) return;
  const videoTitle = field('video').files[0]?.name.replace(/\.mp4$/i,'') || '';
  if (!/^# /m.test(raw)) {
    field('description').value = raw.trim();
    return;
  }
  const result = metadata(raw,field('format').value === 'short',videoTitle);
  field('title').value = result.title;
  field('description').value = result.description;
  field('tags').value = result.tags.join(', ');
}

async function previewCover() {
  if (coverUrl) URL.revokeObjectURL(coverUrl);
  coverUrl = undefined;
  validatedCover = undefined;
  const image = el('preview');
  image.hidden = true;
  image.removeAttribute('src');
  const input = field('cover');
  input.setCustomValidity('');
  const file = input.files[0];
  const short = field('format').value === 'short';
  el('cover-hint').textContent = (short ? 'Ảnh dọc 9:16' : 'Ảnh ngang 16:9') + ' · Tối đa 2 MB';
  if (!file) return;
  try {
    if (file.size > 2_000_000 || !['image/png','image/jpeg'].includes(file.type)) throw Error('Chọn ảnh PNG hoặc JPEG tối đa 2 MB.');
    const bitmap = await createImageBitmap(file);
    const {width,height} = bitmap;
    bitmap.close();
    if (input.files[0] !== file || (field('format').value === 'short') !== short) return;
    if (short ? width >= height : width <= height) throw Error(short ? 'Short cần ảnh bìa dọc.' : 'Bản ngang cần ảnh bìa ngang.');
    if (coverUrl) URL.revokeObjectURL(coverUrl);
    coverUrl = URL.createObjectURL(file);
    validatedCover = file;
    image.src = coverUrl;
    image.hidden = false;
    el('cover-hint').textContent += ` · ${width} × ${height}`;
  } catch (error) {
    if (input.files[0] !== file || (field('format').value === 'short') !== short) return;
    input.setCustomValidity(error.message);
    el('cover-hint').textContent = error.message;
  }
}
function runImport() { importInfo().catch(error=>say(error.message)); }
field('metadata').onchange = runImport;
field('cover').onchange = previewCover;
field('format').onchange = () => {runImport();previewCover();};
field('video').onchange = () => {
  const file = field('video').files[0];
  if (!file) return;
  field('format').value = /(?:^|[-_\s])(?:shorts?|doc)\.mp4$/i.test(file.name) ? 'short' : 'long';
  if (!field('title').value) field('title').value = file.name.replace(/\.mp4$/i,'').slice(0,100);
  runImport();
  previewCover();
};
field('privacy').onchange = () => {
  const scheduled = field('privacy').value === 'scheduled';
  el('schedule').hidden = !scheduled;
  field('publishAt').required = scheduled;
};
el('timezone').textContent = 'Múi giờ thiết bị · ' + Intl.DateTimeFormat().resolvedOptions().timeZone;

function settings(values) {
  const title = values.get('title').trim();
  const description = values.get('description').trim();
  const tags = [...new Set(values.get('tags').split(',').map(tag=>tag.trim()).filter(Boolean))];
  const tagLength = tags.reduce((sum,tag)=>sum + [...tag].length + (tag.includes(' ') ? 2 : 0),0) + Math.max(0,tags.length-1);
  if (!title || [...title].length > 100 || /[<>\r\n]/.test(title)) throw Error('Nhập tiêu đề từ 1–100 ký tự, không chứa < hoặc >.');
  if (new TextEncoder().encode(description).length > 5000 || /[<>]/.test(description)) throw Error('Mô tả tối đa 5.000 byte, không chứa < hoặc >.');
  if (tagLength > 500) throw Error('Các thẻ vượt quá giới hạn 500 ký tự của YouTube.');
  const privacy = values.get('privacy');
  const status = {privacyStatus:privacy === 'scheduled' ? 'private' : privacy,
    selfDeclaredMadeForKids:values.get('audience') === 'yes',containsSyntheticMedia:values.get('ai') === 'yes',
    embeddable:values.has('embed'),publicStatsViewable:true,license:values.get('license')};
  if (privacy === 'scheduled') {
    const date = new Date(values.get('publishAt'));
    if (!Number.isFinite(date.getTime()) || date <= new Date()) throw Error('Chọn giờ công khai trong tương lai.');
    status.publishAt = date.toISOString();
  }
  return {snippet:{title,description,tags,categoryId:values.get('category'),defaultLanguage:'vi'},
    status,playlists:values.getAll('playlist'),notify:values.has('notify')};
}

async function submitJob() {
  busy = true;
  controls();
  const progress = el('progress');
  progress.hidden = false;
  try {
    const destination = channels.get(job.channelId);
    if (!destination || channel?.id !== job.channelId) throw Error('Chọn lại đúng kênh đã tạo lượt tải này.');
    await sendVideo(job,(url,options)=>api(destination,url,options),(step,bytes)=>{
      progress.value = Math.floor(100 * bytes / job.file.size);
      say(step + ' · ' + progress.value + '%');
    });
    job.complete = true;
    void loadChannelVideos();
    say(job.settings.status.publishAt ? 'Đã đặt lịch công khai · ' + localeDate(job.settings.status.publishAt) : 'YouTube đã nhận video.');
    el('submit').textContent = 'Chọn video khác';
  } catch (error) {
    say((job.videoId ? 'YouTube đã nhận video. ' : '') + error.message);
  } finally {
    if (job.videoId) {
      const studio = el('studio');
      studio.href = 'https://studio.youtube.com/video/' + job.videoId + '/edit';
      studio.hidden = false;
    }
    busy = false;
    controls();
    if (job.complete) el('submit').disabled = false;
  }
}
el('retry').onclick = submitJob;
el('skip').onclick = () => {job.skipCover = true;submitJob();};
window.addEventListener('beforeunload',event=>{
  if (job && !job.complete) {event.preventDefault();event.returnValue = '';}
});
form.onsubmit = event => {
  event.preventDefault();
  if (job?.complete) {
    job = undefined;
    el('studio').hidden = el('progress').hidden = true;
    el('submit').textContent = 'Tải lên YouTube';
    field('video').value = field('metadata').value = field('cover').value = '';
    field('title').value = field('description').value = field('tags').value = '';
    previewCover();
    say('');
    field('video').focus();
    return;
  }
  if (busy || connecting || loadingOptions || job || !channel) return;
  try {
    const file = field('video').files[0];
    if (!file?.size || !/\.mp4$/i.test(file.name)) throw Error('Chọn một video MP4.');
    const cover = field('cover').files[0];
    if (cover && cover !== validatedCover) throw Error('Kiểm tra ảnh bìa đã chọn.');
    const prepared = settings(new FormData(form));
    const destination = channel;
    if (prepared.playlists.some(id=>!destination.playlistIds.has(id))) {
      throw Error('Chọn lại danh sách phát thuộc kênh nhận video.');
    }
    const review = el('review');
    el('review-text').textContent = [prepared.snippet.title,destination.title,cover?.name,
      prepared.status.publishAt ? 'Công khai lúc ' + localeDate(prepared.status.publishAt) : labels[prepared.status.privacyStatus]].filter(Boolean).join(' · ');
    review.returnValue = 'cancel';
    review.addEventListener('close',()=>{
      if (review.returnValue !== 'upload') return;
      if (channel !== destination || connecting) return say('Kênh đã thay đổi. Kiểm tra và xác nhận lại.');
      job = {file,cover,settings:prepared,channelId:destination.id,playlistsDone:new Set()};
      submitJob();
    },{once:true});
    review.showModal();
  } catch (error) {say(error.message);}
};
if (!clientId) channelNotice('Chưa cấu hình Google Client ID cho trang web.');
controls();
