import {indexCorpus as baseIndex} from '../fusion/src/core/search.mjs';
import {createFusionSearch} from '../fusion/src/core/query.mjs';

export function indexCorpus(data){
  return createFusionSearch(data,baseIndex);
}
