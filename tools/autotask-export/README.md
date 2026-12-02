# TranTech Autotask export

A small tool that downloads every Autotask company and contact and saves them as one encrypted file (`.ttdir`). You upload that file on **Clients → Autotask directory** in the Phone Planner.

It has no dependencies, so there's no `npm install`. It needs Node.js 20 or later ([nodejs.org](https://nodejs.org), LTS). This folder works on its own: copy it to any TranTech computer that has Node.js.

## Use it

1. In the Phone Planner, open **Clients → Autotask directory** and copy the key (`ttdk1_…`).
2. Double-click **`Start Autotask Export.cmd`**. A small black window opens (keep it open) and your browser shows the export page.
3. Paste the key. The browser remembers it next time. Enter the Autotask API user's username, secret and integration code.
4. Click **Export and encrypt**. When it finishes, the `.ttdir` file downloads.
5. Upload the file on **Clients → Autotask directory**, then delete it from Downloads.
6. Click **Close the tool**, or close the black window.

The Autotask API user needs read access to Companies and Contacts. **Options** on the page can include inactive records, limit company types, or set the Autotask zone URL by hand.

## Safe by design

- The file is encrypted so only your Phone Planner server can open it. This tool can't read it back, and nothing else is written to disk.
- The API secret and integration code are used for this export only. They're never saved, logged or put in the file. Only the key, which isn't secret, is remembered by the browser.
- The page runs only on this computer (`127.0.0.1`), behind a one-time link, and accepts requests only from itself. It closes after 30 idle minutes.

## Without the window

From a Command Prompt in this folder:

```
node export.mjs --key ttdk1_…
```

It asks for the credentials (hidden as you type) or reads `AUTOTASK_USERNAME`, `AUTOTASK_SECRET` and `AUTOTASK_INTEGRATION_CODE`. Run `node export.mjs --help` for options.

If PowerShell says "running scripts is disabled on this system", use the `.cmd` file or Command Prompt instead. That message is about `npm` in PowerShell, not about this tool.
