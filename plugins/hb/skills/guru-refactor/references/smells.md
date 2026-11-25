# Code smells

> **Source**: a paraphrase of <https://refactoring.guru/refactoring/smells> and the page of each smell. This file copies no text. Each entry gives the link to its source page.

Each **Treatment** item names a technique. Find the technique in [techniques.md](techniques.md).

## Contents

- [Bloaters](#bloaters): [Long Method](#long-method), [Large Class](#large-class), [Primitive Obsession](#primitive-obsession), [Long Parameter List](#long-parameter-list), [Data Clumps](#data-clumps)
- [Object-Orientation Abusers](#object-orientation-abusers): [Switch Statements](#switch-statements), [Temporary Field](#temporary-field), [Refused Bequest](#refused-bequest), [Alternative Classes with Different Interfaces](#alternative-classes-with-different-interfaces)
- [Change Preventers](#change-preventers): [Divergent Change](#divergent-change), [Shotgun Surgery](#shotgun-surgery), [Parallel Inheritance Hierarchies](#parallel-inheritance-hierarchies)
- [Dispensables](#dispensables): [Comments](#comments), [Duplicate Code](#duplicate-code), [Data Class](#data-class), [Dead Code](#dead-code), [Lazy Class](#lazy-class), [Speculative Generality](#speculative-generality)
- [Couplers](#couplers): [Feature Envy](#feature-envy), [Inappropriate Intimacy](#inappropriate-intimacy), [Incomplete Library Class](#incomplete-library-class), [Message Chains](#message-chains), [Middle Man](#middle-man)

## Bloaters

Bloaters are code, methods, and classes that became too large to work with easily. Usually they grow slowly as the program changes. This occurs most when nobody makes an effort to remove them.

### Long Method

- **Signs**: A method has too many lines of code. A method of more than ten lines is a reason to examine it.
- **Cause**:
  - Developers add code to a method and remove none. Code is easier to write than to read, so nobody sees the smell until the method is very large.
  - To add two lines to an existing method seems easier than to create a new method. Then the method gets one more line, and one more.
- **Treatment**:
  - Rule: if you want to write a comment about some code in a method, move that code to a new method. This rule applies to one line too, if the line needs an explanation. A method with a descriptive name makes its body unnecessary to read.
  - To make a method body shorter, use [Extract Method](techniques/composing-methods.md#extract-method).
  - If local variables and parameters prevent the extraction, use [Replace Temp with Query](techniques/composing-methods.md#replace-temp-with-query), [Introduce Parameter Object](techniques/simplifying-method-calls.md#introduce-parameter-object), or [Preserve Whole Object](techniques/simplifying-method-calls.md#preserve-whole-object).
  - If those techniques do not help, move the full method to a separate object with [Replace Method with Method Object](techniques/composing-methods.md#replace-method-with-method-object).
  - Conditional operators and loops show code that can become its own method. For a conditional, use [Decompose Conditional](techniques/simplifying-conditional-expressions.md#decompose-conditional). For loops, try [Extract Method](techniques/composing-methods.md#extract-method).
- **Payoff**:
  - Classes with short methods stay in use longest. A longer method is harder to understand and to maintain.
  - A long method is a good place for duplicate code to hide.
- **Performance**: More methods almost never decrease performance by an amount that matters. Clear code also makes real performance problems easier to find and correct.
- **Source**: <https://refactoring.guru/smells/long-method>

### Large Class

- **Signs**: A class has many fields, many methods, or many lines of code.
- **Cause**:
  - Classes usually start small. They become too large as the program grows.
  - As with long methods, a new feature usually seems easier to put in an existing class than in a new class.
- **Treatment**: When one class does too many different jobs, think about a division of the class.
  - [Extract Class](techniques/moving-features-between-objects.md#extract-class) helps if a part of the behavior of the class can become a separate component.
  - [Extract Subclass](techniques/dealing-with-generalization.md#extract-subclass) helps if a part of the behavior can have different implementations, or if the code uses that part rarely.
  - [Extract Interface](techniques/dealing-with-generalization.md#extract-interface) helps if you must list the operations and behaviors that are available to the client.
  - If the class is responsible for the graphical interface, a separate domain object can possibly take a part of its data and behavior. Then two places possibly must each keep a copy of some data, and the copies must stay consistent. [Duplicate Observed Data](techniques/organizing-data.md#duplicate-observed-data) gives a way to do this.
- **Payoff**:
  - Developers do not have to remember a large number of attributes of one class.
  - In many cases, the division prevents duplicate code and duplicate functions.
- **Source**: <https://refactoring.guru/smells/large-class>

### Primitive Obsession

- **Signs**:
  - The code uses primitives, and not small objects, for simple tasks. Examples are currency, ranges, and special strings for phone numbers.
  - The code uses constants to encode information. Example: the constant `USER_ADMIN_ROLE = 1` identifies the users with administrator rights.
  - The code uses string constants as field names in data arrays.
- **Cause**:
  - A primitive field is much easier to create than a new class. A developer adds one field for some data, and later one more in the same way. The class becomes very large and hard to use.
  - Primitives frequently simulate types. A set of numbers or strings is the list of permitted values for an entity. Constants give clear names to these values, so the constants spread through the code.
  - Primitives also simulate fields. A class contains a large array of mixed data. String constants that the class specifies are the array indices for this data.
- **Treatment**:
  - If you have many different primitive fields, some of them can possibly go together into a new class. It is better to move the behavior that belongs to this data into the class too. Try [Replace Data Value with Object](techniques/organizing-data.md#replace-data-value-with-object).
  - If method parameters use the values of primitive fields, use [Introduce Parameter Object](techniques/simplifying-method-calls.md#introduce-parameter-object) or [Preserve Whole Object](techniques/simplifying-method-calls.md#preserve-whole-object).
  - When variables encode complicated data, use [Replace Type Code with Class](techniques/organizing-data.md#replace-type-code-with-class), [Replace Type Code with Subclasses](techniques/organizing-data.md#replace-type-code-with-subclasses), or [Replace Type Code with State/Strategy](techniques/organizing-data.md#replace-type-code-with-statestrategy).
  - If some of the variables are arrays, use [Replace Array with Object](techniques/organizing-data.md#replace-array-with-object).
- **Payoff**:
  - Objects make the code more flexible than primitives do.
  - The code is easier to understand and better organized. The operations on particular data are in one place. Nobody has to guess the reason for strange constants in an array.
  - Duplicate code is easier to find.
- **Source**: <https://refactoring.guru/smells/primitive-obsession>

### Long Parameter List

- **Signs**: A method has more than three or four parameters.
- **Cause**:
  - A long list can occur after one method merges several types of algorithms. The list possibly controls which algorithm runs and how it runs.
  - A long list can also be a side effect of work to make classes more independent. Example: the code that creates the objects for a method moves from the method to its caller. The caller then passes the objects as parameters. The original class no longer knows the relations between the objects, and the dependency decreases. But each created object needs its own parameter.
  - Such lists are hard to understand. As a list grows, it starts to contradict itself and becomes hard to use. A method does not need a long list when the data of its own object is sufficient. If its own object does not contain all the necessary data, the method can receive a different object that gets the data.
- **Treatment**:
  - Examine the values that the caller passes. If some arguments are only the results of method calls on a different object, use [Replace Parameter with Method Call](techniques/simplifying-method-calls.md#replace-parameter-with-method-call). That object can be in a field of the class, or the method can receive it as a parameter.
  - If the parameters are a group of data from one object, pass that object to the method with [Preserve Whole Object](techniques/simplifying-method-calls.md#preserve-whole-object).
  - If the parameters come from different sources, pass them as one parameter object with [Introduce Parameter Object](techniques/simplifying-method-calls.md#introduce-parameter-object).
- **Payoff**:
  - The code is shorter and easier to read.
  - The work can show duplicate code that nobody saw before.
- **Ignore when**: Do not remove parameters if the removal causes an unwanted dependency between classes.
- **Source**: <https://refactoring.guru/smells/long-parameter-list>

### Data Clumps

- **Signs**: The same group of variables occurs in several places in the code. An example is the set of parameters for a database connection. Make each such group its own class.
- **Cause**:
  - Frequently, poor program structure or copy-and-paste programming causes these groups.
  - Test: delete one value of the group. If the other values then make no sense, the group of variables is a good candidate for one object.
- **Treatment**:
  - If the repeated data are the fields of a class, use [Extract Class](techniques/moving-features-between-objects.md#extract-class) to give the fields a class of their own.
  - If methods receive the same group in their parameters, use [Introduce Parameter Object](techniques/simplifying-method-calls.md#introduce-parameter-object) to make the group a class.
  - If the code passes some of the data to other methods, think about passing the full data object and not single fields. [Preserve Whole Object](techniques/simplifying-method-calls.md#preserve-whole-object) helps with this.
  - Examine the code that uses these fields. This code possibly belongs in a data class.
- **Payoff**:
  - The code is easier to understand and better organized. The operations on particular data are in one place.
  - The code is smaller.
- **Ignore when**: A method that receives a full object, and not only primitive values, can create an unwanted dependency between the two classes.
- **Source**: <https://refactoring.guru/smells/data-clumps>

## Object-Orientation Abusers

Each smell in this group is an incomplete or incorrect use of the principles of object-oriented programming.

### Switch Statements

- **Signs**: The code has a complex `switch` operator or a sequence of `if` statements.
- **Cause**:
  - Object-oriented code typically has few `switch` and `case` operators.
  - Frequently the code for one `switch` is in different places in the program. When you add a condition, you must find all of that code and change it.
  - Rule: when you see `switch`, think of polymorphism.
- **Treatment**:
  - To isolate the `switch` and put it in the correct class, you possibly need [Extract Method](techniques/composing-methods.md#extract-method) and then [Move Method](techniques/moving-features-between-objects.md#move-method).
  - Sometimes the `switch` uses a type code, for example to change the runtime mode of the program. Then use [Replace Type Code with Subclasses](techniques/organizing-data.md#replace-type-code-with-subclasses) or [Replace Type Code with State/Strategy](techniques/organizing-data.md#replace-type-code-with-statestrategy).
  - After you specify the inheritance structure, use [Replace Conditional with Polymorphism](techniques/simplifying-conditional-expressions.md#replace-conditional-with-polymorphism).
  - If the operator has few conditions and all of them call the same method with different parameters, polymorphism is unnecessary. Divide that method into smaller methods with [Replace Parameter with Explicit Methods](techniques/simplifying-method-calls.md#replace-parameter-with-explicit-methods). Then change the `switch` to agree.
  - If `null` is one of the conditional options, use [Introduce Null Object](techniques/simplifying-conditional-expressions.md#introduce-null-object).
- **Payoff**: The code is better organized.
- **Ignore when**:
  - The `switch` operator does simple actions. Then there is no reason to change the code.
  - A factory pattern uses the `switch` to select the class that it creates. [Factory Method](../../guru-patterns/references/factory-method.md) and [Abstract Factory](../../guru-patterns/references/abstract-factory.md) frequently do this.
- **Source**: <https://refactoring.guru/smells/switch-statements>

### Temporary Field

- **Signs**: Some fields get their values only in special conditions, so objects need them only then. At all other times, the fields are empty.
- **Cause**:
  - Frequently a developer creates temporary fields for an algorithm that needs many inputs. The developer puts this data in fields of the class and not in a large number of method parameters. Only the algorithm uses these fields.
  - Such code is hard to understand. You expect data in the fields of an object, but the fields are almost always empty.
- **Treatment**:
  - Put the temporary fields and all the code that operates on them in a separate class with [Extract Class](techniques/moving-features-between-objects.md#extract-class). This creates a method object. The result is the same as the result of [Replace Method with Method Object](techniques/composing-methods.md#replace-method-with-method-object).
  - Use [Introduce Null Object](techniques/simplifying-conditional-expressions.md#introduce-null-object). Put it in the place of the conditional code that tested if the temporary fields had values.
- **Payoff**: The code is clearer and better organized.
- **Source**: <https://refactoring.guru/smells/temporary-field>

### Refused Bequest

- **Signs**: Of the methods and properties that a subclass inherits from its parents, it uses only some. Then the hierarchy is incorrect. Possibly no code uses the unnecessary methods, or the subclass redefines them to give exceptions.
- **Cause**: A developer created the inheritance only to use the code of a superclass again. But the superclass and the subclass are fully different.
- **Treatment**:
  - If the inheritance makes no sense and the subclass has nothing in common with the superclass, remove the inheritance with [Replace Inheritance with Delegation](techniques/dealing-with-generalization.md#replace-inheritance-with-delegation).
  - If the inheritance is correct, remove the unnecessary fields and methods from the subclass. Move all the fields and methods that the subclass needs from the parent class into a new superclass. Make the two classes inherit from the new superclass with [Extract Superclass](techniques/dealing-with-generalization.md#extract-superclass).
- **Payoff**: The code is clearer and better organized. Nobody has to ask why one class inherits from an unrelated class.
- **Source**: <https://refactoring.guru/smells/refused-bequest>

### Alternative Classes with Different Interfaces

- **Signs**: Two classes do identical functions but have different method names.
- **Cause**: The developer who created one of the classes probably did not know that an equivalent class existed.
- **Treatment**: Try to give the classes a common interface.
  - Use [Rename Method](techniques/simplifying-method-calls.md#rename-method) to make the method names identical in all the alternative classes.
  - Use [Move Method](techniques/moving-features-between-objects.md#move-method), [Add Parameter](techniques/simplifying-method-calls.md#add-parameter), and [Parameterize Method](techniques/simplifying-method-calls.md#parameterize-method) to make the signatures and the implementations of the methods the same.
  - If the classes duplicate only a part of their functions, try [Extract Superclass](techniques/dealing-with-generalization.md#extract-superclass). The existing classes then become subclasses.
  - After you select and apply a treatment, you can possibly delete one of the classes.
- **Payoff**:
  - You remove unnecessary duplicate code, so the code is smaller.
  - The code is easier to read and to understand. Nobody has to guess why a second class with the same functions exists.
- **Ignore when**: Sometimes a merge of the classes is impossible, or it is so difficult that it has no value. Example: the alternative classes are in different libraries, and each library has its own version of the class.
- **Source**: <https://refactoring.guru/smells/alternative-classes-with-different-interfaces>

## Change Preventers

With these smells, a change in one place in the code makes many changes in other places necessary. Thus development of the program costs more and is more difficult.

### Divergent Change

- **Note**: This smell looks like [Shotgun Surgery](#shotgun-surgery), but it is the opposite smell. With Divergent Change, many changes go to one class. With Shotgun Surgery, one change goes to many classes at the same time.
- **Signs**: When you change a class, you must change many unrelated methods. Example: to add a product type, you must change the methods that find, show, and order products.
- **Cause**: Frequently, poor program structure or copy-and-paste programming causes these changes.
- **Treatment**:
  - Divide the behavior of the class with [Extract Class](techniques/moving-features-between-objects.md#extract-class).
  - If several classes have the same behavior, you can combine the classes through inheritance with [Extract Superclass](techniques/dealing-with-generalization.md#extract-superclass) and [Extract Subclass](techniques/dealing-with-generalization.md#extract-subclass).
- **Payoff**:
  - The code is better organized.
  - The code has less duplication.
  - Support is simpler.
- **Source**: <https://refactoring.guru/smells/divergent-change>

### Shotgun Surgery

- **Note**: This smell looks like [Divergent Change](#divergent-change), but it is the opposite smell. With Divergent Change, many changes go to one class. With Shotgun Surgery, one change goes to many classes at the same time.
- **Signs**: Each change makes many small changes to many different classes necessary.
- **Cause**: A large number of classes share one responsibility. This can occur after too much treatment of [Divergent Change](#divergent-change).
- **Treatment**:
  - Use [Move Method](techniques/moving-features-between-objects.md#move-method) and [Move Field](techniques/moving-features-between-objects.md#move-field) to move the existing behaviors into one class. If no existing class is applicable, create a new class.
  - If the original classes are almost empty after the move, try to remove these classes with [Inline Class](techniques/moving-features-between-objects.md#inline-class).
- **Payoff**:
  - The code is better organized.
  - The code has less duplication.
  - Maintenance is easier.
- **Source**: <https://refactoring.guru/smells/shotgun-surgery>

### Parallel Inheritance Hierarchies

- **Signs**: Each time you create a subclass for one class, you must create a subclass for a different class.
- **Cause**: The hierarchy caused no problem while it was small. As developers added classes, changes became harder and harder.
- **Treatment**: You can remove the duplication of parallel hierarchies in two steps.
  1. Make the instances of one hierarchy refer to the instances of the other hierarchy.
  2. Remove the hierarchy in the referred class with [Move Method](techniques/moving-features-between-objects.md#move-method) and [Move Field](techniques/moving-features-between-objects.md#move-field).
- **Payoff**:
  - The code has less duplication.
  - The organization of the code can become better.
- **Ignore when**: Sometimes parallel hierarchies prevent a larger problem in the architecture of the program. If your attempts to remove the duplication make the code worse, stop. Revert all your changes and accept the code as it is.
- **Source**: <https://refactoring.guru/smells/parallel-inheritance-hierarchies>

## Dispensables

A dispensable is an unnecessary item. Without it, the code is cleaner, more efficient, and easier to understand.

### Comments

- **Signs**: A method is full of comments that explain it.
- **Cause**:
  - An author usually writes comments with good intent, when the author sees that the code is not easy to understand. Such comments hide a problem in code that can be better.
  - A good name for a method or a class is better than any comment.
  - If you think that nobody can understand a fragment without comments, try to change the structure of the code. The aim is to make the comments unnecessary.
- **Treatment**:
  - If a comment explains a complex expression, divide the expression into clear subexpressions with [Extract Variable](techniques/composing-methods.md#extract-variable).
  - If a comment explains a block of code, make this block a separate method with [Extract Method](techniques/composing-methods.md#extract-method). The text of the comment most probably gives the name of the new method.
  - If the method exists but comments must still explain its work, give the method a name that explains itself. Use [Rename Method](techniques/simplifying-method-calls.md#rename-method).
  - If you must state rules about a state that the system needs to operate, use [Introduce Assertion](techniques/simplifying-conditional-expressions.md#introduce-assertion).
- **Payoff**: The code is easier to understand without an explanation.
- **Ignore when**: Comments are sometimes useful.
  - A comment explains why the code has a particular implementation.
  - A comment explains a complex algorithm, after all other methods to simplify the algorithm failed.
- **Source**: <https://refactoring.guru/smells/comments>

### Duplicate Code

- **Signs**: Two code fragments look almost identical.
- **Cause**:
  - Duplication usually occurs when several developers work on different parts of one program at the same time. Each developer has a different task. Thus one developer possibly does not know that a different developer wrote similar code.
  - Some duplication is harder to see. Parts of the code look different but do the same job. This type can be hard to find and to correct.
  - Sometimes duplication is intentional. Near a deadline, when existing code is almost correct for the job, a new developer possibly copies and pastes that code. And in some cases, the developer does not make the effort to clean the code.
- **Treatment**:
  - The same code is in two or more methods of one class: use [Extract Method](techniques/composing-methods.md#extract-method) and call the new method in each place.
  - The same code is in two subclasses at one level of the hierarchy:
    - Use [Extract Method](techniques/composing-methods.md#extract-method) in the two classes. Then use [Pull Up Field](techniques/dealing-with-generalization.md#pull-up-field) for the fields of the method that you move to the superclass.
    - If the duplicate code is in a constructor, use [Pull Up Constructor Body](techniques/dealing-with-generalization.md#pull-up-constructor-body).
    - If the two fragments are similar but have differences, use [Form Template Method](techniques/dealing-with-generalization.md#form-template-method).
    - If two methods do the same job with different algorithms, select the best algorithm and use [Substitute Algorithm](techniques/composing-methods.md#substitute-algorithm).
  - The duplicate code is in two different classes:
    - If the classes are not part of a hierarchy, use [Extract Superclass](techniques/dealing-with-generalization.md#extract-superclass) to create one superclass for them. The superclass keeps all the functions that the classes had.
    - If a superclass is difficult or impossible to create, use [Extract Class](techniques/moving-features-between-objects.md#extract-class) on one of the classes. Then the other class uses the new component.
  - Many conditional expressions run the same code and are different only in their conditions: merge them into one condition with [Consolidate Conditional Expression](techniques/simplifying-conditional-expressions.md#consolidate-conditional-expression). Then use [Extract Method](techniques/composing-methods.md#extract-method) to put the condition in a separate method with a clear name.
  - All branches of a conditional expression run the same code: put that code outside the condition tree with [Consolidate Duplicate Conditional Fragments](techniques/simplifying-conditional-expressions.md#consolidate-duplicate-conditional-fragments).
- **Payoff**:
  - Merged code has a simpler structure and is shorter.
  - Simpler and shorter code is easier to simplify more and costs less to support.
- **Ignore when**: In very rare cases, a merge of two identical fragments can make the code harder to understand.
- **Source**: <https://refactoring.guru/smells/duplicate-code>

### Data Class

- **Signs**: A class contains only fields and simple methods to access them (getters and setters). It is only a container for data that other classes use. It has no other functions, and it cannot operate independently on its own data.
- **Cause**: It is normal for a new class to contain only some public fields, and possibly some getters and setters. But objects are most useful when they contain behavior or operations on their data too.
- **Treatment**:
  - If the class has public fields, use [Encapsulate Field](techniques/organizing-data.md#encapsulate-field) to prevent direct access. Access is then possible only through getters and setters.
  - Use [Encapsulate Collection](techniques/organizing-data.md#encapsulate-collection) for data in collections, such as arrays.
  - Examine the client code that uses the class. You can possibly find functions there that are better in the data class. If you do, use [Move Method](techniques/moving-features-between-objects.md#move-method) and [Extract Method](techniques/composing-methods.md#extract-method) to move these functions to the data class.
  - When the class has good methods, you can possibly remove old methods for data access that give too much access to the class data. [Remove Setting Method](techniques/simplifying-method-calls.md#remove-setting-method) and [Hide Method](techniques/simplifying-method-calls.md#hide-method) can help.
- **Payoff**:
  - The code is easier to understand and better organized. The operations on particular data are in one place.
  - It helps you to find duplicate client code.
- **Source**: <https://refactoring.guru/smells/data-class>

### Dead Code

- **Signs**: The code no longer uses a variable, a parameter, a field, a method, or a class. Usually the item is obsolete.
- **Cause**:
  - The requirements changed, or developers made corrections, and nobody had time to remove the old code.
  - Dead code can also be in a complex conditional, when one branch becomes unreachable because of an error or other conditions.
- **Treatment**: A good IDE finds dead code faster than any other method.
  - Delete unused code and unnecessary files.
  - For an unnecessary class, you can use [Inline Class](techniques/moving-features-between-objects.md#inline-class). If the class is a subclass or has a subclass, you can use [Collapse Hierarchy](techniques/dealing-with-generalization.md#collapse-hierarchy).
  - To remove unnecessary parameters, use [Remove Parameter](techniques/simplifying-method-calls.md#remove-parameter).
- **Payoff**:
  - The code is smaller.
  - Support is simpler.
- **Source**: <https://refactoring.guru/smells/dead-code>

### Lazy Class

- **Signs**: Each class costs time and money to understand and to maintain. A class that does too little to be worth this cost is a lazy class. Delete it.
- **Cause**:
  - Possibly the class was fully functional, but refactoring made it very small.
  - Or possibly its purpose was to support future development that nobody did.
- **Treatment**:
  - For components with almost no use, use [Inline Class](techniques/moving-features-between-objects.md#inline-class).
  - For subclasses with few functions, try [Collapse Hierarchy](techniques/dealing-with-generalization.md#collapse-hierarchy).
- **Payoff**:
  - The code is smaller.
  - Maintenance is easier.
- **Ignore when**: Sometimes a developer creates such a class to show the intent of future development. Then try to keep a balance between clarity and simplicity in the code.
- **Source**: <https://refactoring.guru/smells/lazy-class>

### Speculative Generality

- **Signs**: There is an unused class, method, field, or parameter.
- **Cause**: Sometimes developers write code to support possible future features, and nobody implements those features. The code then becomes hard to understand and to support.
- **Treatment**:
  - To remove unused abstract classes, try [Collapse Hierarchy](techniques/dealing-with-generalization.md#collapse-hierarchy).
  - Remove unnecessary delegation of functions to a different class with [Inline Class](techniques/moving-features-between-objects.md#inline-class).
  - Remove unused methods with [Inline Method](techniques/composing-methods.md#inline-method).
  - Examine methods with unused parameters. [Remove Parameter](techniques/simplifying-method-calls.md#remove-parameter) can help.
  - Delete unused fields.
- **Payoff**:
  - The code is smaller.
  - Support is easier.
- **Ignore when**:
  - You work on a framework. Then it is reasonable to create functions that the framework itself does not use, if the users of the framework need them.
  - A unit test uses the element. Before you delete an element, check that no unit test uses it. Tests sometimes need a way to get internal information from a class or to do special test actions.
- **Source**: <https://refactoring.guru/smells/speculative-generality>

## Couplers

The smells in this group cause too much coupling between classes. Or they show the result when too much delegation replaces the coupling.

### Feature Envy

- **Signs**: A method accesses the data of a different object more than its own data.
- **Cause**: This smell can occur after fields move to a data class. In that case, you can move the operations on the data to that class too.
- **Treatment**: Basic rule: keep things that change at the same time in the same place. Usually data and the functions that use this data change together, but exceptions are possible.
  - If a method clearly belongs in a different place, use [Move Method](techniques/moving-features-between-objects.md#move-method).
  - If only some lines of a method access the data of a different object, use [Extract Method](techniques/composing-methods.md#extract-method) to move those lines.
  - If a method calls functions of several classes, first find the class that contains most of the data that the method uses. Then put the method in this class with that data. As an alternative, use [Extract Method](techniques/composing-methods.md#extract-method) to divide the method into parts that go to different classes.
- **Payoff**:
  - The code has less duplication, if the code that handles the data is in one central place.
  - The code is better organized. The methods that handle data are adjacent to the data.
- **Ignore when**: Sometimes a design keeps behavior apart from the class that has the data, on purpose. The usual advantage is that the behavior can change dynamically. See [Strategy](../../guru-patterns/references/strategy.md), [Visitor](../../guru-patterns/references/visitor.md), and other patterns.
- **Source**: <https://refactoring.guru/smells/feature-envy>

### Inappropriate Intimacy

- **Signs**: A class uses the internal fields of a different class and calls its internal methods.
- **Cause**: Good classes know as little as possible about each other. Such classes are easier to maintain and to use again. Examine classes that are too closely connected.
- **Treatment**:
  - The simplest solution is [Move Method](techniques/moving-features-between-objects.md#move-method) and [Move Field](techniques/moving-features-between-objects.md#move-field). Move the parts from their class to the class that uses them. This works only if the first class does not need these parts.
  - A different solution is [Extract Class](techniques/moving-features-between-objects.md#extract-class) and [Hide Delegate](techniques/moving-features-between-objects.md#hide-delegate) on the class. They make the relations in the code explicit.
  - If the classes depend on each other, use [Change Bidirectional Association to Unidirectional](techniques/organizing-data.md#change-bidirectional-association-to-unidirectional).
  - If the smell is between a subclass and its superclass, consider [Replace Delegation with Inheritance](techniques/dealing-with-generalization.md#replace-delegation-with-inheritance).
- **Payoff**:
  - The code is better organized.
  - Support is simpler, and the code is easier to use again.
- **Source**: <https://refactoring.guru/smells/inappropriate-intimacy>

### Incomplete Library Class

- **Note**: The index of the site lists this smell with the Couplers. The page of the smell puts it in the group "Other Smells".
- **Signs**: A library no longer does all that its users need. Frequently you cannot change the library, because you can only read it.
- **Cause**: The author of the library did not supply the features that you need, or refused to implement them.
- **Treatment**:
  - To add a small number of methods to a library class, use [Introduce Foreign Method](techniques/moving-features-between-objects.md#introduce-foreign-method).
  - For large changes in a class library, use [Introduce Local Extension](techniques/moving-features-between-objects.md#introduce-local-extension).
- **Payoff**: The code has less duplication. You continue to use an existing library and do not write your own library.
- **Ignore when**: An extension of a library can cause more work, if changes to the library make changes in the code necessary.
- **Source**: <https://refactoring.guru/smells/incomplete-library-class>

### Message Chains

- **Signs**: The code has a series of calls such as `a.b().c().d()`.
- **Cause**: In a message chain, a client requests an object, that object requests one more object, and this continues. The client then depends on the path through the class structure. Each change in these relations makes a change to the client necessary.
- **Treatment**:
  - To delete a message chain, use [Hide Delegate](techniques/moving-features-between-objects.md#hide-delegate).
  - Sometimes it is better to think about why the client uses the end object. Possibly it makes sense to use [Extract Method](techniques/composing-methods.md#extract-method) for this function and to move it to the start of the chain with [Move Method](techniques/moving-features-between-objects.md#move-method).
- **Payoff**:
  - The classes of a chain have fewer dependencies on each other.
  - The code has less unnecessary bulk.
- **Ignore when**: If you hide delegates too much, the place where the work really occurs becomes hard to see. Thus prevent the [Middle Man](#middle-man) smell too.
- **Source**: <https://refactoring.guru/smells/message-chains>

### Middle Man

- **Signs**: A class does only one action: it delegates work to a different class. Such a class possibly has no reason to exist.
- **Cause**:
  - This smell can be the result of too much removal of [Message Chains](#message-chains).
  - In other cases, the useful work of a class moved gradually to other classes. The class stays as an empty shell that only delegates.
- **Treatment**: If most methods of a class delegate to a different class, use [Remove Middle Man](techniques/moving-features-between-objects.md#remove-middle-man).
- **Payoff**: The code is smaller.
- **Ignore when**: Do not delete a middle man that exists for a reason.
  - Possibly a developer added it to prevent dependencies between classes.
  - Some patterns create a middle man on purpose, for example [Proxy](../../guru-patterns/references/proxy.md) and [Decorator](../../guru-patterns/references/decorator.md).
- **Source**: <https://refactoring.guru/smells/middle-man>
