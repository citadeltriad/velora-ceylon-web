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
