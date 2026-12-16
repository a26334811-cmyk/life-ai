// Small XML helpers shared by the server functions (work24-jobs.js, qnet-schedule.js).
// Reads the first <tag>...</tag> in `block`. The tag may carry attributes (<tag a="1">) and
// its text may be wrapped in CDATA. Returns '' when the tag is missing.
function xmlText(block, tag){
  const m = String(block||'').match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}\\s*>`,'i'));
  return m ? m[1].trim().replace(/^<!\[CDATA\[/,'').replace(/\]\]>$/,'').trim() : '';
}
/* Every entity is turned into its character in ONE pass, so "&amp;lt;" becomes the text "&lt;" and not "<". */
const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decodeXml(s){
  return String(s||'').replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|(amp|lt|gt|quot|apos));/g,(all,dec,hex,name)=>{
    if(name) return NAMED_ENTITIES[name];
    const code=dec!==undefined?Number(dec):parseInt(hex,16);
    return code>0&&code<=0x10FFFF&&!(code>=0xD800&&code<=0xDFFF)?String.fromCodePoint(code):all;
  });
}
module.exports = { xmlText, decodeXml };
