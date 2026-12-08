import React from 'react';
import { Composition } from 'remotion';
import { COMP_ID, DURATION, FPS, Promo } from './Main';
export const Root: React.FC = () => (
  <Composition id={COMP_ID} component={Promo} durationInFrames={DURATION} fps={FPS} width={1080} height={1920} defaultProps={{ bgm: true }} />
);
