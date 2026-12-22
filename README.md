# Nebula Node website

The landing page for Nebula Node. It is one page, `public/index.html`, with its recordings, stills and font in `public/media`. There is no server, database or build step.

Each recording downloads only when a visitor is about to see it. Files in `public/media` are cached for a year, so when you change one, give it a new name and update the page.

## See it locally

Open `public/index.html` in a browser, keeping the `media` folder beside it. The forms send for real from there too.

## Forms

Both forms send to one Formspree form, which emails each enquiry. The address is set in `NEBULA_FORMS` near the end of `public/index.html`. Each email says whether it is a contact or design partner enquiry.

Set `mode` to `'demo'` to try the forms without sending anything.

## Publish

Import this repository in Vercel. `vercel.json` has the settings, and only the `public` folder is put online. No environment variables are needed.

`assets/` holds the original brand files, fonts and older screenshots. The page does not load them.
