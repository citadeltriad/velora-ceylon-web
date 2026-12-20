# Velora Ceylon (working name)

Luxury, private-access website for a highland retreat in Badulla, Sri Lanka.
The brand name is a placeholder and will change.

## What's here

A static site, no build step:

- `index.html`: the whole page (HTML, CSS and JavaScript inline)
  - cinematic hero with five cross-fading scenes, gold Cinzel wordmark and a private-email gate
  - The Sanctuary, The Residences, Experiences, a Dunhinda Falls band, Badulla heritage, a private enquiry form, and the footer
  - an ambient sound toggle, synthesised with Web Audio (no audio files)
- `img/`: AI-generated mood photographs (JPEG). Replace them with real photography of the property before launch.
- `villa-3d/`: the interactive 3D villa (three.js, built and minified; about 6.7 MB, loaded only when a visitor taps "Explore in 3D").
  - It opens full screen in an iframe and is removed again on close, so it never slows the rest of the page.
  - Options in the iframe URL: `?time=evening`, `?view=vTop|vStreet|vPool`, `?labels=0|1`, `?title=0`, `?ui=0`.
  - Models and textures come from Poly Haven (CC0). Source and build tools are kept outside this repo.
  - Host the site over http(s): the 3D files do not load from a double-clicked `index.html`.

Fonts: Cinzel (wordmark and small caps), Cormorant Garamond (text) and Noto Serif Sinhala, from Google Fonts.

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
- [ ] A backend for the access gate and enquiry form (both forms only validate input for now)
- [ ] Domain, analytics and privacy notice
