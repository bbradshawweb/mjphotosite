// Bound to Website Inquiries. Keep the intake file ID in script properties.
function setupMetaFamily() {
  importMetaFamily();
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'importMetaFamily')) {
    ScriptApp.newTrigger('importMetaFamily').timeBased().everyMinutes(5).create();
  }
}

function importMetaFamily() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('LIVE') !== 'yes') return;
  const source = SpreadsheetApp.openById(props.getProperty('META_FAMILY_BOOK')).getSheetByName('Sheet1');
  const data = source.getDataRange().getDisplayValues();
  const headers = data.shift();
  const timing = 'when_would_you_like_to_take_family_photos?';
  if (!['id','form_id','email','full_name',timing].every(k => headers.includes(k))) {
    throw new Error('Check Meta Family Leads headers');
  }
  if (!data.length) return;
  const notes = source.getRange(2,1,data.length,1).getNotes();
  let invalid = 0;
  data.forEach((row,i) => {
    const get = k => String(row[headers.indexOf(k)] || '').replace(/[\r\n\t]+/g,' ').trim().slice(0,500);
    const number = k => get(k).replace(/^[a-z]+:/i,'');
    if (number('form_id') !== '1901338440997175') return;
    const id = 'meta:' + number('id');
    const marker = 'Imported ' + id;
    if (notes[i][0] === marker) return;
    const email = get('email');
    const name = get('full_name');
    if (!/^meta:\d+$/.test(id) || !name || !email || email.length > 254) {
      invalid++;
      return;
    }
    const test = email === 'test@meta.com' && name.startsWith('<test lead:');
    const organic = get('is_organic').toLowerCase() === 'true';
    const p = {
      id, test, first:test ? '[TEST] Meta family form' : name.slice(0,100),
      email, session:'Family', method:'Email', phone:'', people:'', location:'', place:'', zip:'',
      when:get(timing).replace(/_/g,' '), notes:test ? 'Synthetic lead. Do not reply.' : '',
      form:'Meta Instant Form', landing:'',
      tags:{
        utm_source:test ? 'test' : 'meta', utm_medium:organic ? 'organic_social' : 'paid_social',
        utm_campaign:get('campaign_name'), utm_content:get('ad_name'), placement:get('platform'),
        campaign_id:number('campaign_id'), adset_id:number('adset_id'), ad_id:number('ad_id'),
        form_id:number('form_id'), adset:get('adset_name'), submitted:get('created_time')
      }
    };
    // save_ deduplicates under the website lock, even if the note write failed.
    const result = locked_(() => save_(p));
    if (result.ok) source.getRange(i+2,1).setNote(marker);
  });
  if (invalid) throw new Error('Check incomplete Meta Family Leads rows: ' + invalid);
}
