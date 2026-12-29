# Manual Test Matrix

Load: `npm start` (temporary profile) or about:debugging → Load Temporary Add-on.

| #   | Scenario             | Steps                                                                                                                 | Expected                                                             |
| --- | -------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| 1   | Single monitor spawn | Save preset 0,0,1200,1000. Page ▸ Create New Window ▸ preset                                                          | Window at top-left                                                   |
| 2   | Dual monitor spawn   | Preset 1920,0,1900,1040. Create window                                                                                | Appears on monitor 2                                                 |
| 3   | Negative coords      | Preset -1920,0,… with monitor left of primary                                                                         | Appears on left monitor                                              |
| 4   | OS clamping          | Preset 50000,50000                                                                                                    | Window lands clamped to edge; no crash                               |
| 5   | Capture round-trip   | Position window manually, action ▸ Create New Window ▸ Use Current Position; restart browser; create from that preset | Clone appears at captured position                                   |
| 6   | Link open            | Right-click a link ▸ preset                                                                                           | New window at preset with that URL                                   |
| 7   | Blocked scheme       | Right-click `javascript:` bookmarklet-style link                                                                      | Blank window + notification                                          |
| 8   | Tab move to window   | 2 windows; tab ▸ window row                                                                                           | Tab appended                                                         |
| 9   | Tab move to tab      | tab ▸ a specific tab row                                                                                              | Tab lands adjacent                                                   |
| 10  | Pinned tab move      | Drag-free move of pinned tab via menu                                                                                 | Allowed or notified; no ghost                                        |
| 11  | Tab to new window    | tab ▸ New Window at… ▸ preset                                                                                         | Tab relocated into positioned window                                 |
| 12  | Stale menu           | Close window W; within 200 ms click W's menu row                                                                      | Notification "no longer exists"-style, no crash                      |
| 13  | Internal page        | Right-click page area of about:home                                                                                   | MonitorMaster absent from page menu; toolbar-button menu still works |
| 14  | Persistence          | Add/edit/delete presets; restart                                                                                      | State matches last edit                                              |
| 15  | Manager live refresh | Open toolbar popup; open/close tabs & windows elsewhere (popup stays open)                                            | List updates ≤1 s                                                    |
| 16  | Manager auto-hide    | Open toolbar popup; click elsewhere                                                                                   | Popup hides                                                          |
| 17 | Import/export | Export presets → edit file → Import | Fresh ids, invalid entries skipped w/ reasons |
| 18 | Shortcuts | Alt+Shift+1 (preset 1 saved) | Window snaps; Alt+Shift+M opens popup |
