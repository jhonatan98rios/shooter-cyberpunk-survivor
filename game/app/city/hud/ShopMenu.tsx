"use client";

import { useSyncExternalStore } from "react";
import { EMPTY_PROFILE, profile } from "../game/profile";

export const useProfile = () => useSyncExternalStore(profile.subscribe, profile.get, () => EMPTY_PROFILE);
