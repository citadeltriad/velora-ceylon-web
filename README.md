# Velora Ceylon (working name)

Luxury, private-access website for a highland retreat in Badulla, Sri Lanka.
The brand name is a placeholder and will change.

## What's here

A static site, no build step:

- `index.html`: the whole page (HTML, CSS and JavaScript inline)
  - cinematic hero with five cross-fading scenes, gold Cinzel wordmark and a private-email gate
  - The Sanctuary, The Residences, Experiences, a Dunhinda Falls band, Badulla heritage, a private enquiry form, and the footer
  - a slow, melancholic piano-and-strings loop written with Web Audio (no audio files). It fades in on the visitor's first tap or key press; SOUND pauses and resumes it, and the choice is remembered
  - a full-screen menu on phones and tablets (under 900px)
  - the enquiry form opens WhatsApp or the visitor's email app with the request written out. The numbers are in `CONTACT` in the page script: Citadel's for now, change them before launch
- `img/`: AI-generated mood photographs (WebP) and `share.jpg`, the link-preview image. Replace them with real photography of the property before launch.
- `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`: the gold V icon.
- `villa-3d/`: the interactive 3D villa (three.js, built and minified; about 6.7 MB, loaded only when a visitor taps "Explore in 3D").
  - It opens full screen in an iframe and is removed again on close, so it never slows the rest of the page.
  - Options in the iframe URL: `?time=evening`, `?view=vTop|vStreet|vPool`, `?labels=0|1`, `?title=0`, `?ui=0`.
  - Its script and models start downloading quietly once a visitor scrolls near the 3D section (skipped on data saver and 2G), and the viewer preloads the models first, so it usually opens in a second or two.
  - Models and textures come from Poly Haven (CC0). Source and build tools are kept outside this repo.
  - Host the site over http(s): the 3D files do not load from a double-clicked `index.html`.

Fonts: Cinzel (wordmark and small caps), Cormorant Garamond (text) and Noto Serif Sinhala, from Google Fonts.

## Hosting

A Cloudflare Worker serving static assets (`wrangler.jsonc`), deployed by Cloudflare from `main`.
`.assetsignore` keeps this README and the config off the site; `_headers` sets security and cache headers.
The page has `noindex` while it is a concept, and the link-preview tags use the workers.dev address: update both at launch.

## Run locally

```sh
npx serve .
# or
python3 -m http.server 8080
```

## Before launch

- [ ] Final brand name, logo and copy
- [ ] Real figures (residences, acreage, altitude) and travel times
- [ ] Real photography
- [ ] Velora's own WhatsApp number and email in `CONTACT` (the forms use Citadel's for now)
- [ ] Remove `noindex` and change the link-preview address to the real domain
- [ ] Domain, analytics and privacy notice
