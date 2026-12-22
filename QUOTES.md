# Website quote requests

The website saves directly to Sheets and sends its own email. Keep the original Zap active for the Fillout backup link. Family leads from the Meta Instant Form enter the same tracker through a separate private spreadsheet.

## Local review

- Run `node --test tests/*.test.mjs` from the website root.
- Run `node scripts/preview-quotes.mjs`. Open http://127.0.0.1:49451/quote.html for the native form, or http://127.0.0.1:49451/ in a fresh tab for the 15-second banner. Direct visits, dismissals and opens suppress the banner for the tab. Only visible time counts. The preview blocks marketing tags and simulates the save without contacting Google.
- The form requires an email for Reply-To. Text and Call also require a phone. Session date, group size, ZIP and notes are optional. Free text, names and contact details stay out of the custom analytics payloads. Mask the entire form in Clarity. Check automatic event and advanced matching settings in Meta before release.

## Private Google setup

Use the separate Website Inquiries spreadsheet in the photography account. Do not modify the gallery script. In Extensions > Apps Script, the bound project's Code.gs should match `quote-apps-script/Code.gs`. The owner runs `setupQuotes` once from the editor, grants access and checks the execution log. This checks B5:AF5 on Inquiries, remembers the book ID in private script properties and installs one 15-minute retry trigger. The published script runs as the owner. Keep the spreadsheet and source project private.

Deploy as a versioned web app, execute as the owner, access Anyone (anonymous visitors), and put the resulting /exec URL in `quote-config.js`. Only the endpoint URL goes in that file. Never put an access token or spreadsheet ID there. The app only accepts POSTs. Test mode is the default, and accepts one fixed fictional request ID. For code changes update the existing deployment to a new version.

## Acceptance and cutover

The Google test below is for initial setup or a separate test deployment. A live deployment rejects test requests. Use the local simulation for routine checks. Do not pause production traffic to repeat the test.

1. With the server in test mode, run `node scripts/preview-quotes.mjs --google-test`. Open http://127.0.0.1:49452/quote.html. Use fictional inputs. This preview replaces contact and message fields with a fixed test fixture and sends one real notification to the business, with Reply-To set to quote-test@example.com. Do not reply. A repeat with the same test ID returns the original receipt without another email. Do not delete the test row while testing. Exclude the [TEST] inquiry (Source test) from reporting.
2. Check the browser confirmation, the exact row in Sheets, Received in Mountain Time, the Sent status and a single inbox message with the correct Reply-To. Verify the desktop form and mobile banner. Test a dropped connection and retry using the same details. The submission event must follow a confirmed save. A browser timeout is ambiguous, so check the Sheet before resubmitting via another channel.
3. When ready, run `enableQuotes` in the editor, set `enabled: true` in quote-config.js and bump the quote-config.js query version on index.html, packages.html and quote.html. Preview with the agreed test tools before pushing. A browser receipt requires a readable response after the Google redirect. Do not switch to no-cors. Confirm the public deployment works in signed-in and private browsers, and in the Meta in-app browser.
4. Owner pushes. Verify real analytics separately. In GA4 check quote_started and generate_lead, in Meta check QuoteFormStarted, QuoteFormEnded and Lead, and in Clarity check quote_started and quote_submitted. Check the quote_method (direct or banner) in GA4 and Meta. Confirm campaign labels reach the sheet. Ad click IDs stay in the browser, outside the sheet. The local preview never sends production analytics.
5. Roll back by disabling the website flag, bumping its query version and publishing. Verify Fillout first, then run `pauseQuotes` to stop live intake. The retry trigger continues processing existing saved requests. Keep the Zap until the backup workflow has been replaced and all old links retired.

## Family Instant Form

Meta delivers the Higher Intent family form to Sheet1 in the private Meta Family Leads spreadsheet. Keep automatic connections for future forms off. Only the form ID in `quote-apps-script/MetaLeads.gs` is imported. New forms need their own field mapping and a delivery check.

For a fresh installation, add MetaLeads.gs beside Code.gs in the private quote project. Set the script property `META_FAMILY_BOOK` to the intake spreadsheet ID. Running `setupMetaFamily` as the owner imports existing unprocessed leads immediately and installs one five-minute timer. The timer runs the saved project code independently of the versioned web app. Running `pauseQuotes` also pauses these imports. Meta can still deliver rows to Sheet1 while paused.

The importer marks processed IDs with cell notes in column A. Keep those notes and the Request ID in the tracker intact to prevent duplicate processing. Received (MT) records the import time. Other campaign tags includes the original submission time. The normal email queue handles notifications and Reply-To. Check Apps Script executions for errors if a new row stays unmarked. Exclude Source `test` from reporting.

For the website, `QuoteFormEnded` and `Lead` describe the same confirmed quote. Count it once. Meta records native submissions itself. The importer sends no additional pixel or Conversions API events.

## Operations

Use the Status dropdown, Quoted price, Booked revenue and Follow-up notes. Keep row 5 and the field order intact. Always sort whole records. Each quote has a request ID. Pending means waiting for mail quota, Retry means mail failed, and Needs review or Check delivery requires manual inbox review. Check the tracker even if no mail arrives. The script retries failed live mail up to four attempts. It does not automatically resend ambiguous sends. The public form uses validation, a hidden bot field and basic volume limits. Monitor unusual traffic and Google quotas. Avoid copying inquiries or private spreadsheet links into the public repository.
