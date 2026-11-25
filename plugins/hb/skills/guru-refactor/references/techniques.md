# Technique index

> **Source**: a paraphrase of <https://refactoring.guru/refactoring/techniques> and the page of each technique. This file copies no text.

Find the technique. Then read its entry in the group file.

## Composing Methods

Long methods hide the logic of the code and are hard to change. These techniques make methods simpler, remove duplicate code, and prepare the code for later changes.

Group file: [techniques/composing-methods.md](techniques/composing-methods.md)

| Technique | Problem that it solves |
| --- | --- |
| [Extract Method](techniques/composing-methods.md#extract-method) | A fragment of code in a method can be a group of its own. |
| [Inline Method](techniques/composing-methods.md#inline-method) | The body of a method is easier to understand than the method itself. |
| [Extract Variable](techniques/composing-methods.md#extract-variable) | An expression is hard to understand. |
| [Inline Temp](techniques/composing-methods.md#inline-temp) | A temporary variable holds the result of a simple expression and does nothing more. |
| [Replace Temp with Query](techniques/composing-methods.md#replace-temp-with-query) | A local variable holds the result of an expression for later use. |
| [Split Temporary Variable](techniques/composing-methods.md#split-temporary-variable) | One local variable holds different intermediate values in a method. The variable is not a loop variable. |
| [Remove Assignments to Parameters](techniques/composing-methods.md#remove-assignments-to-parameters) | The body of a method assigns a value to a parameter. |
| [Replace Method with Method Object](techniques/composing-methods.md#replace-method-with-method-object) | The local variables of a long method depend on each other so much that Extract Method is not possible. |
| [Substitute Algorithm](techniques/composing-methods.md#substitute-algorithm) | A new algorithm must replace the algorithm that a method implements. |

## Moving Features between Objects

These techniques move functions between classes safely and create new classes. They also make implementation details private.

Group file: [techniques/moving-features-between-objects.md](techniques/moving-features-between-objects.md)

| Technique | Problem that it solves |
| --- | --- |
| [Move Method](techniques/moving-features-between-objects.md#move-method) | A different class uses a method more than the class of the method does. |
| [Move Field](techniques/moving-features-between-objects.md#move-field) | A different class uses a field more than the class of the field does. |
| [Extract Class](techniques/moving-features-between-objects.md#extract-class) | One class does the work of two classes. |
| [Inline Class](techniques/moving-features-between-objects.md#inline-class) | A class does almost nothing and has no responsibility. Nobody plans to give it more responsibilities. |
| [Hide Delegate](techniques/moving-features-between-objects.md#hide-delegate) | The client gets object B from object A and then calls a method of object B. |
| [Remove Middle Man](techniques/moving-features-between-objects.md#remove-middle-man) | A class has too many methods that only delegate to other objects. |
| [Introduce Foreign Method](techniques/moving-features-between-objects.md#introduce-foreign-method) | A utility class does not have a method that you need, and you cannot add the method to the class. |
| [Introduce Local Extension](techniques/moving-features-between-objects.md#introduce-local-extension) | A utility class does not have some methods that you need, and you cannot add them to the class. |

## Organizing Data

These techniques help with data handling. They replace primitives with classes that have behavior. They also make the associations between classes simpler, so classes are easier to move and to use again.

Group file: [techniques/organizing-data.md](techniques/organizing-data.md)

| Technique | Problem that it solves |
| --- | --- |
| [Change Value to Reference](techniques/organizing-data.md#change-value-to-reference) | Many identical instances of one class must become one object. |
| [Change Reference to Value](techniques/organizing-data.md#change-reference-to-value) | A reference object is too small and changes too rarely to be worth the management of its life cycle. |
| [Duplicate Observed Data](techniques/organizing-data.md#duplicate-observed-data) | Classes that are responsible for the GUI keep domain data. |
| [Self Encapsulate Field](techniques/organizing-data.md#self-encapsulate-field) | The code in a class accesses the private fields of the class directly. |
| [Replace Data Value with Object](techniques/organizing-data.md#replace-data-value-with-object) | A data field of a class has its own behavior and related data. |
| [Replace Array with Object](techniques/organizing-data.md#replace-array-with-object) | An array contains data of different types. |
| [Change Unidirectional Association to Bidirectional](techniques/organizing-data.md#change-unidirectional-association-to-bidirectional) | Each of two classes needs the features of the other class. But the association goes in only one direction. |
| [Change Bidirectional Association to Unidirectional](techniques/organizing-data.md#change-bidirectional-association-to-unidirectional) | Two classes have an association in two directions, but one class does not use the features of the other. |
| [Encapsulate Field](techniques/organizing-data.md#encapsulate-field) | A class has a public field. |
| [Encapsulate Collection](techniques/organizing-data.md#encapsulate-collection) | A class has a collection field with a simple getter and setter for the full collection. |
| [Replace Magic Number with Symbolic Constant](techniques/organizing-data.md#replace-magic-number-with-symbolic-constant) | The code uses a number that has a special meaning. |
| [Replace Type Code with Class](techniques/organizing-data.md#replace-type-code-with-class) | A class has a type code field. The values of the type do not change the behavior of the program. |
| [Replace Type Code with Subclasses](techniques/organizing-data.md#replace-type-code-with-subclasses) | A type code directly changes the behavior of the program: conditionals run different code for each value. |
| [Replace Type Code with State/Strategy](techniques/organizing-data.md#replace-type-code-with-statestrategy) | A type code changes the behavior, but subclasses cannot replace it. |
| [Replace Subclass with Fields](techniques/organizing-data.md#replace-subclass-with-fields) | Subclasses are different only in methods that return constants. |

## Simplifying Conditional Expressions

The logic of conditionals often becomes more complicated with time. These techniques make conditionals simpler.

Group file: [techniques/simplifying-conditional-expressions.md](techniques/simplifying-conditional-expressions.md)

| Technique | Problem that it solves |
| --- | --- |
| [Consolidate Conditional Expression](techniques/simplifying-conditional-expressions.md#consolidate-conditional-expression) | Several conditionals give the same result or do the same action. |
| [Consolidate Duplicate Conditional Fragments](techniques/simplifying-conditional-expressions.md#consolidate-duplicate-conditional-fragments) | All branches of a conditional contain identical code. |
| [Decompose Conditional](techniques/simplifying-conditional-expressions.md#decompose-conditional) | A conditional (`if`-`then`-`else` or `switch`) is complex. |
| [Replace Conditional with Polymorphism](techniques/simplifying-conditional-expressions.md#replace-conditional-with-polymorphism) | A conditional does different actions for different object types or properties. |
| [Remove Control Flag](techniques/simplifying-conditional-expressions.md#remove-control-flag) | A boolean variable is the control flag for several boolean expressions. |
| [Replace Nested Conditional with Guard Clauses](techniques/simplifying-conditional-expressions.md#replace-nested-conditional-with-guard-clauses) | Nested conditionals make the normal flow of the code hard to see. |
| [Introduce Null Object](techniques/simplifying-conditional-expressions.md#introduce-null-object) | Some methods return `null` and not a real object, so the code has many `null` checks. |
| [Introduce Assertion](techniques/simplifying-conditional-expressions.md#introduce-assertion) | A part of the code is correct only when some conditions or values are true. |

## Simplifying Method Calls

With these techniques, method calls become simpler and clearer. Thus the interfaces between classes become simpler too.

Group file: [techniques/simplifying-method-calls.md](techniques/simplifying-method-calls.md)

| Technique | Problem that it solves |
| --- | --- |
| [Add Parameter](techniques/simplifying-method-calls.md#add-parameter) | A method does not have all the data that it needs for some actions. |
| [Remove Parameter](techniques/simplifying-method-calls.md#remove-parameter) | The body of a method does not use a parameter. |
| [Rename Method](techniques/simplifying-method-calls.md#rename-method) | The name of a method does not explain what the method does. |
| [Separate Query from Modifier](techniques/simplifying-method-calls.md#separate-query-from-modifier) | A method returns a value and also changes something in an object. |
| [Parameterize Method](techniques/simplifying-method-calls.md#parameterize-method) | Several methods do similar actions. Only their internal values, numbers, or operations are different. |
| [Introduce Parameter Object](techniques/simplifying-method-calls.md#introduce-parameter-object) | Methods contain a group of parameters that repeats. |
| [Preserve Whole Object](techniques/simplifying-method-calls.md#preserve-whole-object) | The code gets several values from an object and passes them to a method as parameters. |
| [Remove Setting Method](techniques/simplifying-method-calls.md#remove-setting-method) | A field must get its value only at creation and must not change after that. |
| [Replace Parameter with Explicit Methods](techniques/simplifying-method-calls.md#replace-parameter-with-explicit-methods) | A method has parts, and the value of a parameter selects the part that runs. |
| [Replace Parameter with Method Call](techniques/simplifying-method-calls.md#replace-parameter-with-method-call) | The caller calls a query method and passes the result as a parameter, but the method can call the query itself. |
| [Hide Method](techniques/simplifying-method-calls.md#hide-method) | No other class uses a method, or only the hierarchy of its own class uses it. |
| [Replace Constructor with Factory Method](techniques/simplifying-method-calls.md#replace-constructor-with-factory-method) | A complex constructor does more than set parameter values in the fields of the object. |
| [Replace Error Code with Exception](techniques/simplifying-method-calls.md#replace-error-code-with-exception) | A method returns a special value that shows an error. |
| [Replace Exception with Test](techniques/simplifying-method-calls.md#replace-exception-with-test) | The code throws an exception where a simple test is sufficient. |

## Dealing with Generalization

These techniques are for abstraction. They move functions up and down the inheritance hierarchy and create classes and interfaces. They also replace inheritance with delegation, or delegation with inheritance.

Group file: [techniques/dealing-with-generalization.md](techniques/dealing-with-generalization.md)

| Technique | Problem that it solves |
| --- | --- |
| [Pull Up Field](techniques/dealing-with-generalization.md#pull-up-field) | Two classes have the same field. |
| [Pull Up Method](techniques/dealing-with-generalization.md#pull-up-method) | Subclasses have methods that do similar work. |
| [Pull Up Constructor Body](techniques/dealing-with-generalization.md#pull-up-constructor-body) | Subclasses have constructors whose code is mostly identical. |
| [Push Down Field](techniques/dealing-with-generalization.md#push-down-field) | Only some subclasses use a field of the superclass. |
| [Push Down Method](techniques/dealing-with-generalization.md#push-down-method) | Only one subclass, or a small number of subclasses, uses a behavior of the superclass. |
| [Extract Subclass](techniques/dealing-with-generalization.md#extract-subclass) | A class has features that the code uses only in some cases. |
| [Extract Superclass](techniques/dealing-with-generalization.md#extract-superclass) | Two classes have common fields and methods. |
| [Extract Interface](techniques/dealing-with-generalization.md#extract-interface) | Several clients use the same part of the interface of a class, or two classes have a part of their interface in common. |
| [Collapse Hierarchy](techniques/dealing-with-generalization.md#collapse-hierarchy) | A subclass is almost the same as its superclass. |
| [Form Template Method](techniques/dealing-with-generalization.md#form-template-method) | Subclasses implement algorithms that have similar steps in the same sequence. |
| [Replace Inheritance with Delegation](techniques/dealing-with-generalization.md#replace-inheritance-with-delegation) | A subclass uses only a part of the methods of its superclass, or it cannot inherit the data of the superclass. |
| [Replace Delegation with Inheritance](techniques/dealing-with-generalization.md#replace-delegation-with-inheritance) | Many simple methods of a class delegate to all the methods of a different class. |
