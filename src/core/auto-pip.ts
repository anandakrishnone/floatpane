export type AutoPiPTrigger = () => Promise<void> | void;

export class AutoPiPManager {
  private registered = false;

  isRegistered(): boolean {
    return this.registered;
  }

  enable(trigger: AutoPiPTrigger): boolean {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return false;
    }

    try {
      navigator.mediaSession.setActionHandler(
        'enterpictureinpicture' as MediaSessionAction,
        () => {
          void trigger();
        },
      );
      this.registered = true;
      return true;
    } catch {
      this.registered = false;
      return false;
    }
  }

  disable(): void {
    if (!this.registered) return;
    this.registered = false;
    try {
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        navigator.mediaSession.setActionHandler(
          'enterpictureinpicture' as MediaSessionAction,
          null,
        );
      }
    } catch {
      // Unsupported action in this browser
    }
  }
}
