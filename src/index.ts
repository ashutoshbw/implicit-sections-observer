export interface Entry {
  target: HTMLHeadingElement;
  topNotIntersectingRatio?: number;
  intersectionRatio: number;
  isIntersecting: boolean;
}

interface Inputs {
  headings: NodeListOf<HTMLHeadingElement> | HTMLHeadingElement[];
  contentContainer?: HTMLElement | null;
  marginTop?: number;
  marginBottom?: number;
}

export interface ObservationData {
  entries: Entry[];
  topIntersectingEntry?: Required<Entry>;
  bottomIntersectingEntry?: Omit<Entry, 'topNotIntersectingRatio'>;
  scrollTop: number;
  scrollDiff: number;
  timestamp: number;
  timeDiff: number;
}

export interface ForseenObservationData {
  entries: Entry[];
  topIntersectingEntry: Required<Entry>;
  bottomIntersectingEntry?: Omit<Entry, 'topNotIntersectingRatio'>;
}

export function implicitSectionsObserver(
  { headings, contentContainer, marginTop = 0, marginBottom = 0 }: Inputs,
  cb: (data: ObservationData) => void,
) {
  headings = Array.isArray(headings) ? headings : [...headings];
  if (!contentContainer) contentContainer = document.body;
  const firstHeading = headings[0];
  if (!firstHeading)
    throw new Error('At least one heading must be provided to observe.');

  let previousScrollTop = 0; // It's intentionally kept as 0 here to avoid forced reflow initially which can cause if you set it initially as `scrollY`.
  let previousTopHeadingIndex = 0;
  let previousBottomHeadingIndex = headings.length - 1;
  let previousIntersectingEntries: Entry[] = [];
  let resizeObserverTriggered = false;
  let resizeObserverTriggerCount = 0;
  let wasInsideContent = false;
  let lastMeasurementTime = performance.now();
  let lastVisualViewportHeight = 0;
  let layoutViewportResized = false;

  const measure = (allowDrawing: boolean = false) => {
    // Using subpixel values for coordinates can lead to imprecise calculations in
    // some cases. Rounding them off to nearest integer helps avoid such issues.
    const viewportTop = Math.round(marginTop);
    const viewportBottom = Math.round(
      (window.visualViewport?.height || document.documentElement.clientHeight) -
        marginBottom,
    );

    const contentTop = Math.round(firstHeading.getBoundingClientRect().top);
    const contentBottom = Math.round(
      contentContainer.getBoundingClientRect().bottom,
    );
    const currentScrollTop = scrollY;
    const scrollDiff = currentScrollTop - previousScrollTop;
    const currentTime = performance.now();
    const timeDiff = currentTime - lastMeasurementTime;
    const observationData: ObservationData = {
      entries: [],
      scrollTop: currentScrollTop,
      scrollDiff,
      timestamp: currentTime,
      timeDiff,
    };

    if (contentTop >= viewportBottom || contentBottom <= viewportTop) {
      // Content is not in viewport

      if (wasInsideContent) {
        observationData.entries = previousIntersectingEntries.map((entry) =>
          justOutOfViewEntry(entry.target),
        );
        if (allowDrawing) cb(observationData);
        previousTopHeadingIndex = 0;
        previousBottomHeadingIndex = headings.length - 1;
        previousIntersectingEntries = [];
        wasInsideContent = false;
      }
    } else {
      const intersectingEntries: Entry[] = [];

      const isDownScroll = scrollDiff >= 0;
      const startIndex = isDownScroll
        ? previousTopHeadingIndex
        : previousBottomHeadingIndex;
      const startIndexPlusOne = startIndex + 1;
      const step = isDownScroll ? 1 : -1;

      // If the the page is resized while it's scrolling, the already stored
      // previousTopHeadingIndex or previousBottomHeadingIndex may not be relevant
      // anymore. If so happens the cache is reset and measure is called make
      // it work correctly.
      if (
        (isDownScroll &&
          Math.round(headings[startIndex]!.getBoundingClientRect().top) >=
            viewportBottom) ||
        (!isDownScroll &&
          (headings[startIndexPlusOne]
            ? Math.round(
                headings[startIndexPlusOne].getBoundingClientRect().top,
              )
            : contentBottom) <= viewportTop)
      ) {
        resetPositionalCache();
        return measure(allowDrawing);
      }

      for (let i = startIndex; ; i += step) {
        const curH = headings[i] as HTMLHeadingElement;
        const nextH = headings[i + 1];

        // Define implicit section vertical boundaries
        const sectionTop = Math.round(curH.getBoundingClientRect().top);
        const sectionBottom = Math.round(
          nextH
            ? nextH.getBoundingClientRect().top
            : contentContainer.getBoundingClientRect().bottom,
        );
        const sectionHeight = sectionBottom - sectionTop;

        if (sectionTop < viewportBottom && sectionBottom > viewportTop) {
          // current implicit section is intersecting viewport

          if (!intersectingEntries[0]) {
            if (isDownScroll) previousTopHeadingIndex = i;
            else previousBottomHeadingIndex = i;
          }

          const intersectingEntry: Entry = {
            target: curH,
            intersectionRatio:
              (Math.min(sectionBottom, viewportBottom) -
                Math.max(sectionTop, viewportTop)) /
              sectionHeight, // i.e. (intersection bottom - intersection top) / section height
            isIntersecting: true,
          };

          if (sectionTop < viewportTop) {
            intersectingEntry.topNotIntersectingRatio =
              (viewportTop - sectionTop) / sectionHeight;
          }

          ambiPush(intersectingEntries, intersectingEntry, isDownScroll);

          if (
            isDownScroll
              ? sectionBottom >= viewportBottom || i == headings.length - 1
              : sectionTop <= viewportTop || i == 0
          ) {
            if (isDownScroll) previousBottomHeadingIndex = i;
            else previousTopHeadingIndex = i;

            break;
          }
        }
      }

      if (intersectingEntries[0]!.topNotIntersectingRatio === undefined) {
        intersectingEntries[0]!.topNotIntersectingRatio = 0;
      }

      const allEntries = intersectingEntries.slice(0);

      previousIntersectingEntries.forEach((prevEntry) => {
        if (
          !intersectingEntries.some(
            (entry) => entry.target === prevEntry.target,
          )
        ) {
          allEntries.push(justOutOfViewEntry(prevEntry.target));
        }
      });

      observationData.entries = allEntries;
      observationData.topIntersectingEntry =
        intersectingEntries[0] as Required<Entry>;

      if (intersectingEntries.length > 1) {
        observationData.bottomIntersectingEntry = intersectingEntries.at(-1);
      }

      if (allowDrawing) cb(observationData);
      previousIntersectingEntries = intersectingEntries;
      wasInsideContent = true;
    }
    previousScrollTop = currentScrollTop;
    lastMeasurementTime = currentTime;
    return observationData;
  };

  const handleScrollEvent = () => {
    // Resize of page usually results in a scroll event too.
    // But since `measure` is called after such resize, its needless to call
    // `measure` again here. So in this case, it returns early if resize observer
    // triggered except for the frist time(which happens when page loads).
    if (resizeObserverTriggered && resizeObserverTriggerCount > 1) {
      resizeObserverTriggered = false;
      return;
    }

    // Calling `measure` directly here may trigger a scroll-linked positioning warning
    // in some browsers (e.g., Firefox), especially if this observer is used to perform
    // any scroll-based positioning.
    //
    // In my testing, everything still works fine despite the warning, but to be safe,
    // wrapping the call in `requestAnimationFrame` avoids the warning altogether.
    requestAnimationFrame(() => {
      measure(true);
    });
  };

  // Instead putting this in resizeObserver, it's put here because resize event
  // of window trigers before visualViewport resize event and resize observer(based on experimentation).
  // So this way we can know for sure whether layout viewport was resized when
  // visualViewport resize event is triggered.
  function layoutViewportResizeHandler() {
    layoutViewportResized = true;
  }

  function VisualViewportResizeHandler() {
    if (layoutViewportResized) {
      layoutViewportResized = false;
      return;
    }
    if (visualViewport!.scale === 1) {
      const newHeight = visualViewport!.height;
      if (newHeight !== lastVisualViewportHeight) {
        lastVisualViewportHeight = newHeight;
        measure(true);
      }
    }
  }

  const resizeObserver = new ResizeObserver(() => {
    // This is to prevent calling `measure` on the first scroll event that
    // may occur after a resize.
    resizeObserverTriggered = true;

    resizeObserverTriggerCount += 1;

    // The purpose of this initial reset is give it a fresh start. This is
    // necessary because there are no certain way of how things will end up
    // after a resize.
    resetPositionalCache();

    measure(true);

    // Sometimes very rarely a second "nonsensical"(at least to me yet) scroll
    // event occurs after a resize. This second call can mess up things if the
    // positional cache is not reset again.
    resetPositionalCache();
  });

  function ambiPush(arr: unknown[], item: unknown, isScrollDown: boolean) {
    if (isScrollDown) arr.push(item);
    else arr.unshift(item);
    return arr;
  }

  function justOutOfViewEntry(target: HTMLHeadingElement): Entry {
    return {
      target,
      intersectionRatio: 0,
      isIntersecting: false,
    };
  }

  function resetPositionalCache() {
    previousScrollTop = 0;
    previousTopHeadingIndex = 0;
    previousBottomHeadingIndex = headings.length - 1;
  }

  return {
    start() {
      window.addEventListener('scroll', handleScrollEvent);
      window.addEventListener('resize', layoutViewportResizeHandler);
      window.visualViewport?.addEventListener(
        'resize',
        VisualViewportResizeHandler,
      );
      resizeObserver.observe(document.documentElement);
    },
    stop() {
      window.removeEventListener('scroll', handleScrollEvent);
      window.removeEventListener('resize', layoutViewportResizeHandler);
      window.visualViewport?.removeEventListener(
        'resize',
        VisualViewportResizeHandler,
      );
      resizeObserver.disconnect();
    },
    refresh() {
      resetPositionalCache();
      return measure(true);
    },
  };
}

export type Observer = ReturnType<typeof implicitSectionsObserver>;
