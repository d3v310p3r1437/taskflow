"use client";

import { useSyncExternalStore } from "react";
import { readInstallState, subscribeInstall, type InstallState } from "@/lib/pwa/install";

export const useInstallState = (): InstallState => useSyncExternalStore(subscribeInstall, readInstallState, () => "none");
