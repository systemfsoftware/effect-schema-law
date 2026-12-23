import { createRuleTester } from './_tester.js'

import {
  DEFAULT_TAG,
  errorFixFor,
  EXPECTED_TAGGED_ERROR,
  EXPECTED_TAGGED_STRUCT,
  nameFor,
  structFixFor,
} from '../no-manual-tag-member.config.js'
import { noManualTagMember } from '../no-manual-tag-member.js'

const ruleTester = createRuleTester()

const structTag = (ancestor: string | null, member: string, tag: string) => ({
  messageId: 'forbidden' as const,
  data: {
    name: nameFor(ancestor),
    expected: EXPECTED_TAGGED_STRUCT,
    actual: member,
    fix: structFixFor(tag),
  },
})

const errorTag = (ancestor: string, member: string, tag: string) => ({
  messageId: 'forbidden' as const,
  data: {
    name: nameFor(ancestor),
    expected: EXPECTED_TAGGED_ERROR,
    actual: member,
    fix: errorFixFor(tag),
  },
})

ruleTester.run('no-manual-tag-member', noManualTagMember, {
  valid: [
    {
      name: 'Should_Allow_Tag_Inherited_From_TagCarrier_When_Interface_Extends_It',
      code: `
        interface Initial<A, E> extends Proto<A, E>, InitialTag {}
      `,
    },
    {
      name: 'Should_Allow_Tag_Derived_From_Schema_When_Type_Uses_Schema_Type',
      code: `
        type Binary = S.Schema.Type<typeof BinaryBase> & { readonly left: Expr }
      `,
    },
    {
      name: 'Should_Allow_Tag_In_Object_Expression_When_It_Is_Value_Space',
      code: `
        const step = { _tag: 'Step', model, run }
      `,
    },
    {
      name: 'Should_Allow_Tag_PropertyDefinition_When_It_Lives_In_A_Class',
      code: `
        class MyEvent { _tag = 'MyEvent' }
      `,
    },
    {
      name: 'Should_Allow_Tag_As_Literal_TypeArgument_When_It_Is_Not_A_Property',
      code: `
        type Bare = Omit<Full, '_tag'>
      `,
    },
    {
      name: 'Should_Allow_MethodNamed_Tag_When_It_Is_A_MethodSignature',
      code: `
        interface I { _tag(): void }
      `,
    },
    {
      // The rule is grammatical: it reads the key it is given and resolves no
      // indirection. A computed key naming a const is therefore outside it, and
      // this case pins that boundary rather than pretending it is covered —
      // closing it needs a same-file const registry, which is its own change.
      name: 'Should_Allow_Tag_Behind_A_ComputedIdentifier_When_Key_Is_Indirect',
      code: `
        const T = '_tag'
        type Indirect = { [T]: 'Indirect' }
      `,
    },
    {
      name: 'Should_Allow_HandWritten_Tag_When_File_Is_A_Tst_Fixture',
      code: `
        interface Cmd { readonly _tag: 'Cmd' }
      `,
      filename: 'cmd.tst.ts',
    },
  ],
  invalid: [
    {
      name: 'Should_Report_Both_Union_Members_When_TypeAlias_HandWrites_Tag',
      code: `
        type Route = { readonly _tag: 'Reachable'; readonly statusCode: number } | { readonly _tag: 'Unavailable' }
      `,
      errors: [
        structTag('Route', "readonly _tag: 'Reachable'", 'Reachable'),
        // The second variant has no sibling members: an empty sibling set is
        // not an error shape, so it must NOT get the TaggedError wording.
        structTag('Route', "readonly _tag: 'Unavailable'", 'Unavailable'),
      ],
    },
    {
      name: 'Should_Expect_TaggedError_When_Interface_Tag_Has_Only_Error_Sibling',
      code: `
        interface Err { readonly _tag: 'Err'; readonly message: string }
      `,
      errors: [errorTag('Err', "readonly _tag: 'Err'", 'Err')],
    },
    {
      name: 'Should_Report_Open_String_Tag_When_Type_Is_Not_A_Literal',
      code: `
        type Open = { readonly _tag: string }
      `,
      errors: [structTag('Open', 'readonly _tag: string', DEFAULT_TAG)],
    },
    {
      name: 'Should_Report_Union_Type_Tag_When_Value_Is_A_Union',
      code: `
        type Multi = { readonly _tag: 'A' | 'B' }
      `,
      errors: [structTag('Multi', "readonly _tag: 'A' | 'B'", DEFAULT_TAG)],
    },
    {
      name: 'Should_Report_Const_Referenced_Tag_When_Type_Is_A_TypeQuery',
      code: `
        type Ref = { readonly _tag: typeof STEP_TAG }
      `,
      errors: [structTag('Ref', 'readonly _tag: typeof STEP_TAG', DEFAULT_TAG)],
    },
    {
      name: 'Should_Name_The_Variable_When_Tag_Lives_In_Arrow_Return_Type',
      code: `
        const f = (o: O): { _tag: 'Stream'; stream: S } => o
      `,
      errors: [structTag('f', "_tag: 'Stream'", 'Stream')],
    },
    {
      name: 'Should_Report_StringLiteral_Key_When_Key_Written_Quoted',
      code: `
        type K = { readonly '_tag': 'K' }
      `,
      errors: [structTag('K', "readonly '_tag': 'K'", 'K')],
    },
    {
      name: 'Should_Report_Optional_Member_When_Tag_Is_Optional',
      code: `
        type Opt = { _tag?: 'Opt' }
      `,
      errors: [structTag('Opt', "_tag?: 'Opt'", 'Opt')],
    },
    {
      name: 'Should_Use_Anonymous_Name_When_No_Named_Ancestor_Binding_Exists',
      code: `
        consume<{ _tag: 'A' }>()
      `,
      errors: [
        structTag(null, "_tag: 'A'", 'A'),
      ],
    },
    {
      name: 'Should_Report_Tag_When_Key_Is_A_ComputedStringLiteral',
      code: `
        type Computed = { ['_tag']: 'Computed' }
      `,
      errors: [structTag('Computed', "['_tag']: 'Computed'", 'Computed')],
    },
    {
      name: 'Should_Report_Tag_When_ReturnType_Of_A_NamedFunctionDeclaration',
      code: `
        function parse(): { readonly _tag: 'Ok' } { return { _tag: 'Ok' } }
      `,
      errors: [structTag('parse', "readonly _tag: 'Ok'", 'Ok')],
    },
  ],
})
