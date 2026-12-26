import { DEFAULT_PIXELS_PER_SECOND } from '../workstation/workstationSignals';
import { atZoom, type FlowParams, reducedMotion } from './flowParams';

/**
 * The parameters to draw with (spec 010, decisions 10 and 13): the settings,
 * then the zoom, then reduced motion. Gives back the same object until one of
 * them changes, so a frame can compare by reference and allocates nothing.
 */
export class FlowLook {
  private base: FlowParams | null = null;
  private pixelsPerSecond = 0;
  private isReduced = false;
  private resolved: FlowParams | null = null;

  resolve(
    base: FlowParams,
    pixelsPerSecond: number,
    isReduced: boolean,
  ): FlowParams {
    const isSame =
      base === this.base &&
      pixelsPerSecond === this.pixelsPerSecond &&
      isReduced === this.isReduced;
    if (isSame && this.resolved) return this.resolved;

    this.base = base;
    this.pixelsPerSecond = pixelsPerSecond;
    this.isReduced = isReduced;
    const zoomed = atZoom(base, pixelsPerSecond / DEFAULT_PIXELS_PER_SECOND);
    this.resolved = isReduced ? reducedMotion(zoomed) : zoomed;
    return this.resolved;
  }
}
