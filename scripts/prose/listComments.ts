// Lists each comment changed since a commit or tree, HEAD by default, for cr's comment question.
import { parseArgs } from 'node:util'

import { workingTree } from '../git.ts'
import { changedComments } from './changedComments.ts'

const { since } = parseArgs({ options: { since: { type: 'string', default: 'HEAD' } } }).values
const listed = changedComments(since, workingTree())
for (const { entry } of listed) console.log(`${entry}\n`)
const marked = listed.filter(({ faults }) => faults.length).length
console.log(`${listed.length} comments added or changed, ${marked} marked for length.`)
