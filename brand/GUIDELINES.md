# Streams / Brand guidelines
**Many streams. One clear view.**  
Clarity amid concurrency.  
An experiment by HappyMachines.

## Idea
Streams turns a linear AI conversation into a persistent view of the subjects and workstreams it contains. Let the orchestrator track the evolving state of topics so the human can keep their attention on decisions and direction.

The name has two meanings: independent streams of concurrent work, and the serenity of allowing that work to flow without constantly monitoring it.

Brand character: serene, natural, quietly premium, precise, confident, understated. Think calm technology, not productivity theater. The complexity is in the machinery; the experience should be effortless.

## Logo
The primary symbol is three independent currents gently converging toward one point. It represents multiple evolving topics returning to a unified understanding, not a funnel that forces all messages into one chronological stream.

Use the lowercase wordmark **streams** (the product name in prose is **Streams**). The wordmark is outlined in the vector files so the logo is portable, even when the typeface is unavailable.

- Primary light use: Deepwater mark on Mist, Riverstone, or another light neutral.
- Primary dark use: Foam mark on Deepwater.
- Mark only: use in compact surfaces, extension icons and favicons.
- Horizontal lockup: use in product headers.
- Stacked lockup: use for centered hero treatments or launch graphics.
- Black/white marks: use only where color is not available.
- Leave clear space at least equal to 1/4 of the visible symbol height on every side.
- Use the full lockup at 140 CSS px wide or larger where possible. At smaller sizes use the mark alone; inspect at 16 and 24 CSS px.
- Keep the original curve geometry, proportions and direction. No shadows, gradients, extra strokes, rotation or squashing.
- Avoid placing the mark directly over visually busy imagery. Use a solid or softly tinted backdrop.

SVG files are the source of truth; equivalent PNG files are exported at 3× sizes.

## Core palette

| Color | Hex | Purpose |
|---|---|---|
| Deepwater | #142B2B | Primary dark ground, text and light-mode mark |
| Current | #437B7E | Active accents, links, focus, visualized currents |
| Sage | #A5C4B6 | Soft accents, secondary surfaces, illustration |
| Riverstone | #D8D8CC | Dividers, quiet surfaces, borders |
| Mist | #F5F4EF | Primary light ground, warm contrast |
| Foam | #C5D9D0 | Light logo and high-emphasis accents on Deepwater |

Use Deepwater on Mist as the primary text pair. Use Foam or Mist on Deepwater. Do not rely on Sage or Riverstone as small text on Mist. Current should be checked for contrast against its actual surface, especially when used for text, focus or icons.

Status colors are functional and intentionally subordinate to the brand palette. See palette/tokens.json and tokens.css for suggested light-mode status foreground/background pairs. Dark-mode status colors should use host theme tokens or separately validated pairs.

- Pending: neutral stone / gray
- In progress: muted teal
- Needs input: muted amber
- Blocked: terracotta
- Completed: sage green

Always render the status in text, never as color alone. Validate accessible contrast in actual UI and both host themes.

## Typography
- Editorial display: Cormorant Garamond Regular (fallback Georgia, serif).
- Interface and wordmark: Manrope Regular, with stronger weight for headings/labels (fallback system-ui, sans-serif).
- Keep interface text 13–16px where feasible; topic summaries should remain genuinely legible within the narrow side panel.
- Spacious editorial headlines and restrained tracking. Avoid thin serif text at small sizes.
- Fonts are not redistributed in this kit. Obtain them from their official sources with applicable licenses, or use fallbacks. The SVG logo does not depend on installed fonts.

## Photography and art direction
Natural, hyperrealistic photography with strong negative space: slow currents, rippling water, river stones, moss, braided channels, mist, soft sunlight. Use wide aerial river compositions or close-up water textures. Avoid oversaturated turquoise, generic spa stock imagery, neon/cyberpunk motifs, or visual noise. Make each image feel like a quiet frame from a fine-art nature film.

For original imagery, use the following creative brief:
“Wide editorial fine-art photograph of several pristine glacial river channels flowing around dark wet stones and sage moss, subtle turquoise-green water, soft overcast natural light, photographed from above, calm negative space, restrained tonal contrast, realistic natural textures, luxury editorial composition, no typography or visible people, no artificial effects.”

The photography should support the brand surface (landing page, launch visuals, documentation header). Don't put photos behind working topic cards. No third-party photos are bundled.

## Product design
- A compact, stable, scannable collection of cards in the side panel, not a project management dashboard.
- Each card communicates one topic: title, semantic status, current summary, and last meaningful update. Associated session references can remain secondary.
- Use generous breathing room, quiet separators, typography hierarchy, and a small number of restrained accents.
- Prioritize a status label and content over decorative icons or badges.
- Keep positions stable as other streams update; update individual cards in place. Don't animate reordering.
- If animation is desirable, use a short, subtle transition for newly changed content. Respect reduced motion. No constantly moving water background or pulsing indicators.
- Adapt to Copilot’s host theme and available canvas components; preserve the mark and tone even if custom rendering is limited.
- With narrow widths, prefer one vertical column. Do not hide status or truncate crucial information; allow expansion if summaries must be compact.

## Voice and copy
Quiet, concise, reassuring, specific. Tell the user what has changed and what needs attention, not how impressive the agents are. Avoid fake progress, unverifiable completion, or vague AI marketing language.

Primary tagline: **Many streams. One clear view.**
Positioning: **Clarity amid concurrency.**
Alt copy: “Let the work flow.” / “Stay above the current.”

Description: Streams is a living view of the topics that emerge in long-running AI conversations. It helps you follow concurrent work, decisions, and open questions without constantly reconstructing their meaning from chat history.

Use “Streams by HappyMachines” if attribution is needed. Do not brand the core product around Copilot; refer to “Streams for GitHub Copilot” when specifying the integration.
