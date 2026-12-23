# RoofTenders brand

The name, logo, colours, type and voice of the product. Firms' own documents
(responses and supplier packs) carry the firm's branding, never ours.

## Name

RoofTenders, one word, capital R and T. The name lives in `lib/product.ts`.

## Logo

A pitched roof made of five slates, with one lit. The lit slate is the job that
suits you. Use `components/Logo.tsx`: slate on light, white on dark. The clay
slate stays the same on both. Keep a slate's width of clear space around it, and
don't recolour, tilt or outline it.

`app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png` and
`app/opengraph-image.png` are the browser, phone and link preview versions.

## Colour

Tokens are in `app/globals.css`.

| Colour     | Hex       | Use                                      |
| ---------- | --------- | ---------------------------------------- |
| Slate      | `#1C2935` | Text, the menu, the logo                 |
| Clay       | `#E4572E` | The lit slate in the logo only           |
| Clay, deep | `#C7431C` | The main button (white text is readable) |
| Sky        | `#245A7E` | Links, focus, lesser buttons             |
| Lead       | `#F2F5F7` | Page background                          |
| White      | `#FFFFFF` | Cards and forms                          |

**One lit slate.** Clay marks the one thing to do next. If a screen has several
clay buttons side by side, make all but one plain. Errors are crimson
(`--danger`), so they don't look like clay.

## Type

Archivo throughout. Headings are bold and slightly wide, like van signwriting.
Everything else is regular width. No capitals for labels, no italics for effect.

## Voice

Like a good contracts manager talking to a roofer: plain, direct, on their side.

- Say what to do next: "Carry on with your answer", not "Resume workflow".
- Use the trade's words: job, re-roof, buyer, price. Not opportunity or solution.
- Be straight about limits: "You set the price", "We can't promise a win".
- No hype, no exclamation marks, no jargon left unexplained.

Tagline: **Council roofing tenders, found and answered.**
