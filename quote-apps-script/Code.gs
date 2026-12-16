// Bound to the private Inquiries spreadsheet. Run setupQuotes once as its owner.
// An installed web app cannot rely on an active spreadsheet. Save its ID at setup.
const HEADERS = [
  "Name",
  "Status",
  "Received (MT)",
  "Session",
  "Contact by",
  "Email",
  "Phone",
  "Preferred dates",
  "Group size",
  "Location preference",
  "Location",
  "ZIP code",
  "Session notes",
  "Quoted price",
  "Booked revenue",
  "Follow-up notes",
  "Form",
  "Landing page",
  "Source",
  "Medium",
  "Campaign",
  "Content",
  "Term",
  "Campaign ID",
  "Ad set ID",
  "Ad ID",
  "Placement",
  "Other campaign tags",
  "Notification",
  "Attempts",
  "Request ID"
];
const BUSINESS = 'mal.jane.photography@gmail.com';
const DEMO_ID = '146ad15f-5f57-40fa-b550-33478cf83024';
const MAIL = 28, ATTEMPTS = 29, ID = 30;
const FIRST_ROW = 6;
const TAGS = ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','campaign_id','adset_id','ad_id','placement'];

function setupQuotes() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  checkSheet_(book);
  const props = PropertiesService.getScriptProperties();
  props.setProperty('BOOK', book.getId());
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'retryNotifications')) {
    ScriptApp.newTrigger('retryNotifications').timeBased().everyMinutes(15).create();
  }
  console.log('Tracker ready. Remaining notification recipients today: ' + MailApp.getRemainingDailyQuota());
}

// Run from the editor only after acceptance testing. The site has a separate switch.
function enableQuotes() {
  sheet_();
  PropertiesService.getScriptProperties().setProperty('LIVE', 'yes');
}

function pauseQuotes() {
  PropertiesService.getScriptProperties().deleteProperty('LIVE');
}

function checkSheet_(book) {
  const sheet = book.getSheetByName('Inquiries');
  if (!sheet || sheet.getRange(5,2,1,HEADERS.length).getValues()[0].join('|') !== HEADERS.join('|')) {
    throw new Error('Check the Inquiries tab and B5:AF5 headings.');
  }
  return sheet;
}

function sheet_() {
  return checkSheet_(SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('BOOK')));
}

function doPost(e) {
  let result = {ok:false, error:'unavailable'};
  try {
    if (!e.postData || e.postData.contents.length > 16000) return json_({ok:false,error:'invalid'});
    const p = JSON.parse(e.postData.contents);
    const live = PropertiesService.getScriptProperties().getProperty('LIVE') === 'yes';
    if (!p || typeof p !== 'object' || !valid_(p)) return json_({ok:false,error:'invalid'});
    if (live ? (p.test !== false || p.id === DEMO_ID) :
        (p.test !== true || p.id !== DEMO_ID || p.email !== 'quote-test@example.com' || p.first !== 'Test Quote')) {
      return json_({ok:false,error:'inactive'});
    }
    result = locked_(() => save_(p));
  } catch (err) {
    // Never log request contents or include Google errors in a public response.
    console.error('Quote request unavailable');
  }
  return json_(result);
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function locked_(action) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { return action(); }
  finally { lock.releaseLock(); }
}

function valid_(p) {
  const limits = {first:100,email:254,phone:35,when:120,people:4,place:200,zip:10,notes:2500};
  const required = ['first','email'];
  if (p.method !== 'Email') required.push('phone');
  if (p.location === 'I have a place in mind') required.push('place');
  if (p.website !== '' || !Number.isFinite(p.elapsed) || p.elapsed < 1500 ||
      typeof p.id !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(p.id) ||
      !['Family','Couples','Headshots','School dance','Wedding','Just for fun','Something else'].includes(p.session) ||
      !['Email','Text','Call'].includes(p.method) ||
      !['Help me choose','I have a place in mind','Still deciding'].includes(p.location) ||
      !['direct','banner'].includes(p.form) ||
      !['/','/index.html','/packages.html','/quote.html','/book.html','/confirmation.html'].includes(p.landing)) return false;
  for (const key of Object.keys(limits)) {
    if (typeof p[key] !== 'string' || p[key].length > limits[key] ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(p[key]) || (key !== 'notes' && /[\r\n]/.test(p[key]))) return false;
    p[key] = p[key].trim();
    if (required.includes(key) && !p[key]) return false;
  }
  if (!/^[a-z0-9.!#$%&'*+/=?^_{}|~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(p.email) ||
      (p.phone && !/^\d{7,15}$/.test(p.phone.replace(/[\s()+.-]/g,''))) ||
      (p.zip && !/^\d{5}(-\d{4})?$/.test(p.zip)) || (p.people && !/^[1-9]\d{0,3}$/.test(p.people))) return false;
  if (!p.tags || typeof p.tags !== 'object' || Array.isArray(p.tags) || Object.keys(p.tags).length > 20) return false;
  return Object.keys(p.tags).every(k => (TAGS.includes(k) || k === 'site_source_name' || /^utm_[a-z][a-z0-9_]{0,29}$/.test(k)) &&
    typeof p.tags[k] === 'string' && p.tags[k].length <= 500 && !/[\x00-\x1f\x7f]/.test(p.tags[k]));
}

// Keep customer text and numeric-looking ad IDs literal in Sheets.
function literal_(v) {
  return typeof v === 'string' && v ? "'" + v : v;
}

function save_(p) {
  const sheet = sheet_();
  const count = Math.max(0, sheet.getLastRow() - FIRST_ROW + 1);
  const receipt = {ok:true, id:p.id, test:p.test};
  if (count) {
    const rows = sheet.getRange(FIRST_ROW,2,count,HEADERS.length).getValues();
    if (rows.some(row => row[ID] === p.id)) return receipt;
    const recent = rows.filter(row => Date.now() - new Date(row[2]).getTime() < 600000);
    if (recent.length >= 25 || recent.filter(row => String(row[5]).toLowerCase() === p.email.toLowerCase()).length >= 3) {
      return {ok:false,error:'busy'};
    }
  }
  const extras = Object.keys(p.tags).filter(k => !TAGS.includes(k)).map(k => k + '=' + p.tags[k]).join('\n');
  const row = [p.first, 'New', new Date(), p.session, p.method, p.email, p.phone, p.when,
    p.people ? Number(p.people) : '', p.location, p.place, p.zip, p.notes, '', '', '',
    p.form, p.landing, ...TAGS.map(k => p.tags[k] || ''), extras, 'Pending', 0, p.id];
  const n = count + FIRST_ROW;
  if (n > sheet.getMaxRows()) sheet.insertRowsAfter(n - 1, 100);
  sheet.getRange(n,2,1,HEADERS.length).setValues([row.map(literal_)]);
  SpreadsheetApp.flush();
  if (sheet.getRange(n,2+ID).getValue() !== p.id) throw new Error('Save not confirmed');
  try { notify_(sheet, n, row); }
  catch (err) { console.error('Check notification status in Inquiries'); }
  return receipt;
}

function notify_(sheet, n, row) {
  if (!MailApp.getRemainingDailyQuota()) return;
  const status = sheet.getRange(n,2+MAIL,1,2);
  const attempts = Number(row[ATTEMPTS]) + 1;
  const test = row[ID] === DEMO_ID;
  const fields = row.slice(0,MAIL).map((value,i) => {
    if (value === '' || [1,13,14,15].includes(i)) return '';
    const text = i === 2 ? Utilities.formatDate(value,'America/Denver','MMM d, yyyy h:mm a') : value;
    return HEADERS[i] + ': ' + text;
  }).filter(Boolean);
  if (!/^[a-z0-9.!#$%&'*+/=?^_{}|~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(row[5])) {
    status.setValues([['Needs review',attempts]]);
    return;
  }
  const message = {
    to:BUSINESS, replyTo:row[5], name:'Mallory Jane Photography',
    subject:(test ? '[TEST] ' : '') + 'Quote request | ' + row[3] + ' | ' + row[0],
    body:(test ? 'Test only. Please do not reply.\n\n' : '') + fields.join('\n') +
      '\n\nRequest ID: ' + row[ID] + '\n' + sheet.getParent().getUrl() + '#gid=' + sheet.getSheetId() + '&range=B' + n
  };
  // An interrupted send is ambiguous. Flag it for review instead of mailing twice.
  status.setValues([['Check delivery',attempts]]);
  SpreadsheetApp.flush();
  try { MailApp.sendEmail(message); }
  catch (err) {
    status.setValues([[test || attempts >= 4 ? 'Needs review' : 'Retry',attempts]]);
    SpreadsheetApp.flush();
    return;
  }
  status.setValues([['Sent',attempts]]);
  SpreadsheetApp.flush();
}

function retryNotifications() {
  locked_(() => {
    const sheet = sheet_();
    const count = sheet.getLastRow() - FIRST_ROW + 1;
    if (count <= 0) return;
    const rows = sheet.getRange(FIRST_ROW,2,count,HEADERS.length).getValues();
    let sent = 0;
    for (let i=0; i<rows.length && sent<5; i++) {
      const row = rows[i];
      if (!['Retry','Pending'].includes(row[MAIL]) || !row[ID] || Number(row[ATTEMPTS]) >= 4) continue;
      notify_(sheet,FIRST_ROW+i,row);
      sent++;
    }
  });
}
