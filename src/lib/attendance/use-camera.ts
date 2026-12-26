"use client";

import { useSyncExternalStore } from "react";
import { cameraSupported } from "./scan";

const nothing = () => () => {};
/** false on the server and on plain http, so buttons that need the camera never lead nowhere. */
export const useCameraSupported = () => useSyncExternalStore(nothing, cameraSupported, () => false);
