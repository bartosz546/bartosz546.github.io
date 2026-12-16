/** Placeholder scene URL shipped with the design export. */
export const SPLINE_SCENE_PLACEHOLDER = 'https://prod.spline.design/YOUR-SCENE-ID/scene.splinecode';

/**
 * Exported `scene.splinecode` URL of the NEXBOT robot scene: a remix of the
 * NEXBOT community scene (CC BY 4.0, credited in the footer), set up with:
 *  - Scene background off, so the hero backdrop and the "Bartosz Kurek"
 *    watermark show through the transparent canvas.
 *  - The "NEXBOT" text object hidden.
 *  - Mouse Events set to Global (full window), paired with
 *    events-target="global", so the robot's head follows the cursor anywhere.
 *  - Exported for Spline Viewer v2.0.249 (matches SPLINE_VIEWER_VERSION).
 *
 * To swap scenes: Export → Code → Spline Viewer in Spline, then paste the new
 * https://prod.spline.design/<id>/scene.splinecode URL below.
 */
export const SPLINE_SCENE_URL: string =
  'https://prod.spline.design/PAGihPEyMV1TdDWj/scene.splinecode';

export function isSplineSceneConfigured(url: string): boolean {
  return !!url && url !== SPLINE_SCENE_PLACEHOLDER && !url.includes('YOUR-SCENE-ID');
}

/** Pinned @splinetool/viewer version, loaded on demand by the hero. */
export const SPLINE_VIEWER_VERSION = '2.0.249';

/** Module script URL for the pinned Spline viewer web component. */
export const SPLINE_VIEWER_SRC = `https://unpkg.com/@splinetool/viewer@${SPLINE_VIEWER_VERSION}/build/spline-viewer.js`;

/** DOM id of the injected viewer script, so it is added only once. */
export const SPLINE_VIEWER_SCRIPT_ID = 'spline-viewer-script';
