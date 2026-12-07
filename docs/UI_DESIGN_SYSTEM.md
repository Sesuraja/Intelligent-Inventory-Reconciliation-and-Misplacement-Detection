# Warehouse UI and UX guide for RFID inventory reconciliation

The operator opening this dashboard has three questions. How much stock is accounted for? Which shelves need attention? What can I verify next? Use the reference’s compact navigation, quiet data cards and prominent action buttons to answer those questions in that order.

Design reference: Duolio Agency’s *Warehouse Management – SaaS Dashboard & UX UI Design* (WareSync), published 6 June 2026. The colour and typography boards specify the core palette and typeface. The component dimensions, responsive rules and RFID workflows below are recommendations for this software. [Full case study](https://www.behance.net/gallery/250635005/Warehouse-Management-SaaS-Dashboard-UX-UI-Design)

## 1. Colour palette

### Four hex codes printed on the colour board

| Colour | Published hex | Where to use it in this software |
| --- | --- | --- |
| Deep orange | `#FF4F05` | The most important available action, such as **Review exceptions** or **Add product**. Use small amounts for selected indicators. |
| Charcoal | `#222222` | Page titles, KPI numbers, table values and labels on bright orange buttons. |
| Warm white | `#FFFEFB` | The sidebar, utility header and main work area. Let the spacing and panel borders define regions. |
| Green | `#0FBC5F` | An online reader, an in-place tag or a successful operation. Pair the colour with the specific status label. |

The four values above are transcribed from the artwork. The role names describe how to use them here. [Published colour board](https://www.behance.net/gallery/250635005/Warehouse-Management-SaaS-Dashboard-UX-UI-Design/modules/1453300491)

### Supporting colours visible in the dashboard artwork

| Colour | Sampled hex | Source detail | Suggested use |
| --- | --- | --- | --- |
| Soft white | `#FFFDFC` | Large light areas of the product mockup | Raised panels and forms |
| Warm grey | `#FAF8F4` | Inset surfaces in the mockup | KPI tiles, table headers and selected navigation background |
| Indigo | `#4D439F` | Purple utility/action areas | Evidence controls and keyboard focus |
| Muted violet | `#6F66B9` | Lighter purple within the utility treatment | Secondary chart series or a time indicator |
| Signal red | `#E13A3C` | Red status areas | A fault marker or the icon beside **Likely missing** |
| Peach | `#FF9F76` | Gradient around the monitor on the cover | Optional sign-in illustration or presentation background |

These are individual pixel values from the rendered cover. Gradients and image compression produce neighbouring shades. Use one stable token per role. Keep the large peach gradient on a welcome or sign-in surface so operational tables stay easy to scan. [Dashboard cover](https://www.behance.net/gallery/250635005/Warehouse-Management-SaaS-Dashboard-UX-UI-Design/modules/1453302289)

### Suggested implementation tokens

This optional CSS is a copyable specification for a future implementation. The muted text, borders, interaction states and pale status pairs are additions for this application.

```css
:root {
  --canvas: #FFFEFB;
  --panel: #FFFDFC;
  --inset: #FAF8F4;
  --line: #E5DFD7;
  --control-line: #8C8177;
  --ink: #222222;
  --muted-ink: #645D55;
  --action: #FF4F05;
  --action-hover: #FF702F;
  --action-pressed: #B13A09;
  --on-action: #222222;
  --on-action-pressed: #FFFFFF;
  --brand-tint: #FFF0E7;
  --peach: #FF9F76;
  --utility: #4D439F;
  --utility-light: #6F66B9;
  --focus: #4D439F;
  --online: #0FBC5F;
  --alert: #E13A3C;
  --ok-bg: #E7F7EE;       --ok-ink: #075E37;
  --warn-bg: #FFF1D6;     --warn-ink: #894700;
  --danger-bg: #FDEBED;   --danger-ink: #992D30;
  --review-bg: #F0EDFF;   --review-ink: #514295;
  --hardware-bg: #EAF0F5; --hardware-ink: #425366;
}
```

For a small primary-button label, charcoal on the published orange measures **4.83:1**. White on that orange measures **3.30:1**. If white lettering is needed, use the deeper `#B13A09` fill, which gives **6.04:1**. Green works well as a dot or progress fill. For a green badge, use the dark green ink and pale green background above.

## 2. Application structure and dashboard layout

The reference’s Team Overview puts three small metrics beside a prominent shift timer, a grid of worker cards below, and a narrower activity feed alongside them. Its sidebar starts with the brand and an orange add action. The selected subsection has a quiet rounded background. Translate those patterns into shelf comparisons, exception review and physical verification. [Team Overview](https://www.behance.net/gallery/250635005/Warehouse-Management-SaaS-Dashboard-UX-UI-Design/modules/1453302289)

**Suggested desktop dashboard**

```text
Left sidebar (240 px)       Main workspace (12 columns)
───────────────────────    ───────────────────────────────────────────────────
Company logo and name      Page title           Stream / reader · alerts · profile
Dashboard                  Warehouse overview
Inventory                  Registered | In place | Misplaced | Likely missing | Ambiguous
Live Monitoring            Shelf distribution (8 columns)     Status breakdown (4)
AI Exceptions [count]      Discrepancy timeline (8 columns)    Verification feed (4)
History
Reports
Settings · User & Roles
Help & Documentation
Operator / Log out
```

- **Sidebar.** Use the configured company logo and name, a warm-white background and a thin right border. Align 18 px outline icons in one column. Give rows a 40–44 px hit area. Mark the active destination with dark text, a pale orange pill and a solid orange indicator on the right edge. Put the exception count beside its label. Show destinations and actions available to the signed-in role.
- **Header.** Keep the existing stream indicator, alert sound, notifications, refresh and profile controls together. Place the current page title at the left. If the page contains search, label its scope, for example **Search products or EPCs**. Keep it beside the list it filters.
- **KPI row.** Show the label, then the largest figure, then one short qualifier. Use charcoal numerals and reserve state colours for icons and badges. Make an actionable KPI a keyboard-operable button. **Misplaced** opens the discrepancy list with that filter. **Registered tags** is a readout unless it has a real destination.
- **Charts and feed.** Give the shelf chart the widest panel so shelf codes fit. Use violet for **Expected**, green for **Observed** and amber for **Misplaced**. Keep the same colours in the legend and tooltip. Give the verification feed a time, EPC, operator and result per entry. On compact screens, put the feed below the charts.
- **Totals.** Include **Possible unread** in a status breakdown when the data provides it. If a chart shows a subset, label its centre with the plotted subtotal and show registered tags separately. A reader outage should be visible beside the stream status even if the web connection is healthy.

## 3. Typography, spacing and surfaces

The reference specifies **Open Sauce Sans** in Regular, Medium, Semibold and Bold. Use it when available. The project’s existing Inter stack is a suitable fallback, followed by system UI or Segoe UI. Use tabular numerals for changing counts and timestamps. Use monospace for EPCs and reader identifiers so operators can compare individual characters. [Typography board](https://www.behance.net/gallery/250635005/Warehouse-Management-SaaS-Dashboard-UX-UI-Design/modules/1453300499)

| Element | Suggested size / line height | Weight and treatment |
| --- | --- | --- |
| Page title | 26 / 32 px | Bold, sentence case |
| KPI number | 32 / 36 px | Semibold, tabular numerals |
| Card or dialog title | 16 / 22 px | Semibold |
| Navigation, buttons and table rows | 14 / 20 px | Medium for actions, regular for data |
| Metadata, timestamps and badges | 12 / 16 px | Medium, with units beside values |

Use a 4 px spacing unit. Allow 8 px between an icon and label, 12 px between fields, 16 px between related tiles, 24 px for panel padding and 24–32 px for desktop page gutters. Use 10 px corners on fields, 14–16 px on cards and pill ends on compact actions and statuses. Give ordinary panels a 1 px warm border. Save the stronger shadow for a menu, drawer or dialog floating above the workspace.

## 4. Buttons, forms, tables and feedback

| Component | Appearance | Behaviour in this software |
| --- | --- | --- |
| Primary button | Orange pill, charcoal label, 40–44 px high, 16 px horizontal padding | Use one per task area. Examples include **Add product**, **Save assignment** and **Review exceptions**. During submission, show **Saving…** and suppress duplicate submits. |
| Secondary and evidence actions | Warm-white button with a border for **Cancel** or **Export**. Indigo text or a pale violet fill for **View evidence**. | Put the primary action at the end of the group. Give evidence its own target so inspecting a reading cannot change the record. |
| Icon controls and menus | 18 px stroke icon in a 40 px target, a visible focus ring, and a tooltip on hover or focus | Give each icon an accessible name. For sound, expose the current on/off state. Escape closes a menu and returns focus to its trigger. |
| Subpage tabs and filters | Compact horizontal tabs below the page title. Use a selected fill or underline. Show active filters as removable chips. | Keep Inventory and AI Exceptions subpages within their parent. Preserve filters and scroll position when an operator returns from a detail view. |
| Inputs and scan fields | Persistent label above a 40–44 px field. Put example formats below the field and units beside numeric values. | For **Assign tag**, display EPC, product and expected shelf together. Show a validation message beside the offending field and retain the entered values. |
| Data tables | Warm-grey header, white rows, light horizontal dividers, 44–52 px row height. Left-align identifiers and right-align comparable counts. | On discrepancies, lead with EPC, expected shelf, observed shelf and status. Follow with last seen, confidence and **View evidence**. Offer the full EPC when truncation is necessary. |
| Badges | Short text plus a distinct icon, 12 px medium, pale fill and darker ink | Keep the same wording in the list, detail panel and tooltip. A status badge becomes a filter only when presented as an interactive control. |
| Detail panel and dialogs | A right-side panel for reading evidence. A centred dialog with a labelled title and footer for a short task. | Show expected and observed shelf side by side. Put reader health and timestamp next to the reading. On save, show the outcome and restore focus. For destructive settings, name the affected records before confirmation. |
| Live, loading and error states | Stable card sizes, muted skeletons, inline errors with **Retry**, and a timestamp for the last successful update | Distinguish **No items match these filters**, **No readings yet** and **Connection lost**. Keep the last known values visible with a stale indicator during a disconnect. |

Use a 2–3 px indigo focus outline with an offset around interactive controls. Disabled actions should explain the missing prerequisite when it is actionable, for example **Scan an EPC to continue**. Use a short transition for hover and selection. Honour reduced motion, and announce important connection changes without reading every telemetry event aloud.

## 5. RFID status language

| State | Badge and icon | What the operator should see or do |
| --- | --- | --- |
| `IN_PLACE` | Green **In place**, check | Show the expected shelf and the latest supporting read. |
| `MISPLACED` | Amber **Misplaced**, location arrow | Show expected and observed shelves, then offer evidence and verification. |
| `AMBIGUOUS` | Violet **Ambiguous**, branching arrows | Show the candidate shelves and their evidence. Offer a handheld rescan. |
| `POSSIBLE_UNREAD` | Blue-grey **Possible unread**, radio icon | Surface reader health, antenna coverage or the reported reliability reason. Offer hardware inspection or a rescan. |
| `LIKELY_MISSING` | Rose **Likely missing**, search icon | Show last seen, expected shelf and available reader-health evidence. Offer a physical check. |
| `PENDING_VERIFICATION` / `VERIFIED` / `RESOLVED` | Violet clipboard **Pending verification**, green shield **Verified**, neutral check **Resolved** | Show the audit stage separately from the inferred location. A verified item can have a confirmed misplaced location. |

**Example journey.** An operator selects **Misplaced** on the dashboard. AI Exceptions opens with that filter applied. The operator picks an EPC, compares the two shelf locations and opens the existing verification action. The outcome appears in the verification feed. For **Possible unread**, the evidence panel leads with the reader or antenna condition. [Operator guide](USER_GUIDE.md)

## 6. Apply the patterns across the existing screens

| Screen | Recommended composition and main interaction |
| --- | --- |
| Sign in | Show the company identity above the labelled account fields and orange **Sign in** button. Display the RFID scan example beside the form on desktop and in a compact strip above it on phones. Include a pause control and honour the user's reduced-motion setting. |
| Dashboard | Use the KPI strip, shelf comparison, status breakdown, timeline and verification feed shown above. Keep the first exception action visible without scrolling on a typical desktop. |
| Inventory and WMS | Place Products, Tags, Shelves, WMS, Readers and Antennas in local navigation as available. Give the active list one relevant action, such as **Add product** or **Assign tag**. Show expected shelf as master data and observed shelf as telemetry. |
| Live Monitoring | Give the 3D warehouse or raw event stream the main panel. Keep reader health, antenna assignment, last seen and units close to the selected device. On a narrow screen, put the device summary above the event list. |
| AI Exceptions | Use the discrepancy queue as the entry point. Keep Verification & Actions, Session & Ground Truth, and Alerts & Faults within reach. Put the current filter and count above the queue. Carry the selected EPC into the review task. |
| History | Use one chronological list with timestamp, event, subject and actor. Visually distinguish a hardware observation from an operator decision. Maintain the selected time range when inspecting an entry. |
| Reports | Put the time range and column controls above the preview. Keep export formats together in one **Export** menu. Label each metric with its reporting period. |
| Settings, User & Roles, Help | Group settings by operator task. Use clear section headings for hardware, branding and retention. In the role matrix, keep module and role labels visible while scrolling. In Help, use the same labels operators see in navigation. |

## 7. Responsive layout and design review

- **Wide desktop, 1280 px and above.** Use the full sidebar, five KPI tiles and the 8/4 analytics split. Let long chart or table labels wrap before reducing their type size.
- **Tablet or compact desktop, 768–1279 px.** Allow KPI cards to wrap into two or three columns. Collapse the sidebar to a labelled menu when a full rail would squeeze the charts. Stack the shelf chart above the breakdown when its legend no longer fits.
- **Phone or handheld, below 768 px.** Use a drawer for navigation, one column for panels and a 44 px touch target for scanning and verification. Put EPC, status and the next action on the face of each row. Make secondary telemetry available on expansion.
- **Walkthrough for a future design review.** Try a healthy reader, an offline reader, an ambiguous EPC, an empty filtered list and a long EPC on a phone. Check that someone using only the keyboard can open evidence, cancel a dialog and return to the same row. Compare a shelf chart’s labels, series colours and totals with its underlying records.

For a future UI pass, the shared sidebar, header and status badge are the first places to apply the palette. The dashboard is the place to validate hierarchy and chart readability. The discrepancy-to-verification flow is the place to validate whether the design helps an operator make the correct decision.
