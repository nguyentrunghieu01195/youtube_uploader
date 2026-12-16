export function metadata(markdown, short, fallback) {
  markdown = markdown.replace(/\r\n/g,'\n');
  const sections = Object.fromEntries([...markdown.matchAll(/^## ([^\n]+)\n([\s\S]*?)(?=^## |(?![\s\S]))/gm)]
    .map(([, title, body]) => [title.trim().toLocaleLowerCase('vi'), body]));
  const heading = markdown.match(/^# (?:Thông tin đăng\s*[—–-]\s*)?(.+)$/m)?.[1]?.trim();
  const labeled = sections['tiêu đề']?.match(short ? /^- Short[^*]*\*\*(.+?)\*\*/mi : /^- Bản ngang[^*]*\*\*(.+?)\*\*/mi);
  const description = sections[short ? 'mô tả short để dán' : 'mô tả ngang để dán'] ??
    sections['mô tả để đăng'] ?? sections['mô tả để dán'] ?? '';
  return {
    title: labeled?.[1] || (!short && sections['tiêu đề']?.match(/^- \*\*(.+?)\*\*/m)?.[1]) || (heading ? heading + (short ? ' #Shorts' : '') : fallback),
    description: (description.match(/^```[^\n]*\n([\s\S]*?)\n```/m)?.[1] || description.trim())
      .replace(/^\[dán liên kết bản ngang sau khi đăng\][ \t]*\n{0,2}/gmi, '').trim(),
    tags: (sections['thẻ'] || sections['từ khóa'] || '').trim().split(/[,\n]+/)
      .map(tag => tag.trim()).filter(Boolean)
  };
}
