import * as StoreReview from 'expo-store-review';

import { Lab, LabButton } from './Lab';

export default function StoreReviewLab() {
  return (
    <Lab id="review" title="expo-store-review">
      {(log) => (
        <>
          <LabButton id="review" label="Available" onPress={async () => log({ available: await StoreReview.isAvailableAsync(), hasAction: await StoreReview.hasAction() })} />
          <LabButton id="review" label="Request" onPress={async () => { await StoreReview.requestReview(); log('resolved'); }} />
        </>
      )}
    </Lab>
  );
}
