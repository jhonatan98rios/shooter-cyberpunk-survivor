// The music of a map (CityMap.music). The files are all equally loud (art/music/compress.sh), so one volume does for all.

export const MUSIC = {
  volume: 0.3, // under the shots
  waiting: 0.1, // while the world waits: pause, level-up, the end of a run
} as const;
