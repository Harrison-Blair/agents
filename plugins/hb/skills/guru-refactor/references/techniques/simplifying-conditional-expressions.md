# Simplifying Conditional Expressions

> **Source**: a paraphrase of <https://refactoring.guru/refactoring/techniques/simplifying-conditional-expressions> and the page of each technique. This file copies no text. Each entry gives the link to its source page.

The logic of conditionals often becomes more complex over time. The techniques in this group make conditionals simpler.

Each **Fixes smells** item names a smell in [../smells.md](../smells.md).

## Contents

- [Consolidate Conditional Expression](#consolidate-conditional-expression)
- [Consolidate Duplicate Conditional Fragments](#consolidate-duplicate-conditional-fragments)
- [Decompose Conditional](#decompose-conditional)
- [Replace Conditional with Polymorphism](#replace-conditional-with-polymorphism)
- [Remove Control Flag](#remove-control-flag)
- [Replace Nested Conditional with Guard Clauses](#replace-nested-conditional-with-guard-clauses)
- [Introduce Null Object](#introduce-null-object)
- [Introduce Assertion](#introduce-assertion)

## Consolidate Conditional Expression

- **Problem**: Many conditionals give the same result or do the same action.
- **Solution**: Join these conditionals into one expression.
- **Why**:
  - The code has many separate conditional operators that do the same action. The reason for the separation is not clear.
  - The main goal of the technique is to move the conditional to its own method. Then the code is clearer.
- **Steps**:
  1. Before you start, check that the conditionals have no side effects. Each conditional must only return a value and change nothing. A side effect can be in the code that the operator runs. An example is code that adds a value to a variable because of the result of a conditional.
  2. Join the conditionals into one expression with `and` and `or`. The general rule is:
     - Join nested conditionals with `and`.
     - Join consecutive conditionals with `or`.
  3. Use [Extract Method](composing-methods.md#extract-method) on the conditions of the operator. Give the new method a name that shows the purpose of the expression.
- **Example**:

  Before:

  ```text
  function insurancePremium(car)
      if car.age > 20
          return 0
      if car.mileage > 300000
          return 0
      if not car.isRegistered
          return 0
      return car.value * premiumRate
  ```

  After:

  ```text
  function insurancePremium(car)
      if notInsurable(car)
          return 0
      return car.value * premiumRate

  function notInsurable(car)
      return car.age > 20 or car.mileage > 300000 or not car.isRegistered
  ```

- **Benefits**:
  - The code has no duplicate control flow. When you join conditionals that have the same destination, the code shows one complex check that leads to one action.
  - After you join all the operators, you can move the complex expression to a new method. The name of that method can tell the purpose of the conditional.
- **Fixes smells**: [Duplicate Code](../smells.md#duplicate-code)
- **Source**: <https://refactoring.guru/consolidate-conditional-expression>

## Consolidate Duplicate Conditional Fragments

- **Problem**: All branches of a conditional contain the same code.
- **Solution**: Move that code to a position outside the conditional.
- **Why**:
  - Duplicate code is in all branches of a conditional. Frequently, this occurs because the code in the branches changed over time.
  - Work by a team can help to cause this.
- **Steps**:
  1. If the duplicate code is at the start of the branches, move it to a position before the conditional.
  2. If the duplicate code runs at the end of the branches, move it to a position after the conditional.
  3. Sometimes the duplicate code is at a random position in the branches. Then first try to move it to the start or the end of each branch. The correct position depends on one question. Does the duplicate code change the result of the code that follows it?
  4. If the duplicate code has more than one line, try [Extract Method](composing-methods.md#extract-method), if this is appropriate.
- **Example**:

  Before:

  ```text
  if order.isExpress
      cost = basePrice + 20
      log("cost is ready")
  else
      cost = basePrice + 5
      log("cost is ready")
  ```

  After:

  ```text
  if order.isExpress
      cost = basePrice + 20
  else
      cost = basePrice + 5
  log("cost is ready")
  ```

- **Benefits**:
  - The code has no duplicates.
- **Fixes smells**: [Duplicate Code](../smells.md#duplicate-code)
- **Source**: <https://refactoring.guru/consolidate-duplicate-conditional-fragments>

## Decompose Conditional

- **Problem**: A conditional is complex. It can be an `if-then`/`else` or a `switch`.
- **Solution**: Move each complex part of the conditional to its own method. These parts are the condition, the `then` block, and the `else` block.
- **Why**:
  - Longer code is harder to understand. Conditions make code even harder to understand.
  - While you read the `then` block, you forget the condition that controls it.
  - While you read the `else` block, you forget what the `then` block does.
- **Steps**:
  1. Move the condition to its own method with [Extract Method](composing-methods.md#extract-method).
  2. Do the same for the `then` block and the `else` block.
- **Example**:

  Before:

  ```text
  if account.balance < 0 or account.daysOverdue > 30
      fee = account.balance * penaltyRate + lateCharge
  else
      fee = account.balance * normalRate
  ```

  After:

  ```text
  if isInArrears(account)
      fee = penaltyFee(account)
  else
      fee = normalFee(account)
  ```

- **Benefits**:
  - Methods with clear names make the work easier for the person who maintains the code later.
  - The technique also applies to short expressions in conditions. A call such as `isHoliday(date)` is clearer and more descriptive than code that compares dates.
- **Fixes smells**: [Long Method](../smells.md#long-method)
- **Source**: <https://refactoring.guru/decompose-conditional>

## Replace Conditional with Polymorphism

- **Problem**: A conditional does different actions. The action depends on the type or on the properties of an object.
- **Solution**: Create subclasses that match the branches of the conditional. In each subclass, create a shared method and move the code of the related branch to it. Then replace the conditional with a call to that method. Polymorphism then selects the correct implementation from the class of the object.
- **Why**:
  - The technique can help when operators do different tasks that depend on one of these:
    - The class of the object, or the interface that the object implements
    - The value of a field of the object
    - The result of a call to a method of the object
  - A new property or type of object makes you find and extend all similar conditionals. Thus the benefit grows when many methods of an object contain such conditionals.
- **Steps**:
  1. Prepare a class hierarchy for the alternative behaviors. If you do not have one, create it. These techniques can help:
     - [Replace Type Code with Subclasses](organizing-data.md#replace-type-code-with-subclasses) makes a subclass for each value of one property. This is simple but less flexible, because no other property can get subclasses.
     - [Replace Type Code with State/Strategy](organizing-data.md#replace-type-code-with-statestrategy) gives one property its own class, with a subclass for each value. The current class keeps references to these objects and delegates the work to them.
  2. If the method that contains the conditional also does other actions, use [Extract Method](composing-methods.md#extract-method).
  3. In each subclass, override the method that contains the conditional. Copy the code of the related branch into the override.
  4. Remove this branch from the conditional.
  5. Do steps 3 and 4 again until the conditional is empty. Then remove the conditional and make the method abstract.
- **Example**:

  Before:

  ```text
  class Ticket
      function price()
          switch kind
              case CHILD: return baseFare / 2
              case ADULT: return baseFare
              case SENIOR: return baseFare - seniorDiscount
  ```

  After:

  ```text
  abstract class Ticket
      abstract function price()

  class ChildTicket extends Ticket
      function price(): return baseFare / 2
  class AdultTicket extends Ticket
      function price(): return baseFare
  class SeniorTicket extends Ticket
      function price(): return baseFare - seniorDiscount

  // in the client
  fare = ticket.price()
  ```

- **Benefits**:
  - The technique follows the Tell-Don't-Ask principle. It is much easier to tell an object what to do and let it decide how. You do not ask about its state and then act on the answer.
  - It removes many almost identical conditionals.
  - To add a new variant of execution, you only add a new subclass. You do not change the existing code. This follows the Open/Closed Principle.
- **Fixes smells**: [Switch Statements](../smells.md#switch-statements)
- **Source**: <https://refactoring.guru/replace-conditional-with-polymorphism>

## Remove Control Flag

- **Problem**: A boolean variable acts as a control flag for many boolean expressions.
- **Solution**: Use `break`, `continue`, and `return` in place of the variable.
- **Why**:
  - Control flags come from an old style of code. In that style, each function had one entry point (its declaration line) and one exit point (its last line).
  - Modern programming languages make this style obsolete. They have special operators that change the control flow inside loops and other complex structures:
    - `break` stops the loop.
    - `continue` stops the current pass of the loop. Then execution goes to the check of the loop conditions for the next iteration.
    - `return` stops the full function. It returns a result, if the operator gives one.
- **Steps**:
  1. Find the assignment to the control flag that makes execution leave the loop or the current iteration.
  2. Replace that assignment with one of these operators:
     - `break`, if the assignment makes execution leave the loop
     - `continue`, if the assignment makes execution leave the iteration
     - `return`, if the function must return this value
  3. Remove the remaining code and checks that relate to the control flag.
- **Example**:

  Before:

  ```text
  function findAdmin(users)
      found = false
      result = none
      for user in users
          if not found
              if user.role == "admin"
                  result = user
                  found = true
      return result
  ```

  After:

  ```text
  function findAdmin(users)
      for user in users
          if user.role == "admin"
              return user
      return none
  ```

- **Benefits**:
  - Code with a control flag is frequently much heavier than code with control-flow operators.
- **Source**: <https://refactoring.guru/remove-control-flag>

## Replace Nested Conditional with Guard Clauses

- **Problem**: The code has a group of nested conditionals. It is hard to find the normal flow of execution.
- **Solution**: Put each special check and each edge case in its own clause. Put these clauses before the main checks. Ideally, the conditionals make a flat sequence, one after another.
- **Why**:
  - Deeply nested conditionals are easy to see. The indentation of each level makes the shape of an arrow that points to the right.
  - It is hard to understand what each conditional does and how, because the normal flow of execution is not clear.
  - Such conditionals show disorderly growth. Each condition came as a quick fix, with no thought about the structure of the full code.
  - To make the code simpler, move the special cases into separate conditions. When a guard clause is true, its condition stops execution at once and returns a null value. The goal is a flat structure.
- **Steps**:
  1. Try to remove side effects from the code. [Separate Query from Modifier](simplifying-method-calls.md#separate-query-from-modifier) can help. The rearrangement in the next step needs code without side effects.
  2. Find all guard clauses that throw an exception or immediately return a value from the method. Put these conditions at the start of the method.
  3. Make sure that the rearrangement is complete and that all tests pass. Then find out if [Consolidate Conditional Expression](#consolidate-conditional-expression) can join guard clauses that give the same exceptions or return values.
- **Example**:

  Before:

  ```text
  function accessLevel(user)
      level = none
      if user.isBanned
          level = NO_ACCESS
      else
          if user.isGuest
              level = READ_ONLY
          else
              if user.isAdmin
                  level = FULL
              else
                  level = STANDARD
      return level
  ```

  After:

  ```text
  function accessLevel(user)
      if user.isBanned
          return NO_ACCESS
      if user.isGuest
          return READ_ONLY
      if user.isAdmin
          return FULL
      return STANDARD
  ```

- **Source**: <https://refactoring.guru/replace-nested-conditional-with-guard-clauses>

## Introduce Null Object

- **Problem**: Some methods return `null` in place of real objects. Thus the code has many checks for `null`.
- **Solution**: Return a null object in place of `null`. The null object has the default behavior. This technique implements the Null Object design pattern.
- **Why**:
  - Many checks for `null` make the code longer and less clear.
- **Steps**:
  1. Create a subclass of the class in question. This subclass has the role of the null object.
  2. Add the method `isNull()` to both classes. It returns `true` for the null object and `false` for the real class.
  3. Find each place where the code can return `null` in place of a real object. At each such place, return a null object.
  4. Find each place that compares a variable of the real class with `null`. Use a call to `isNull()` there in place of the comparison.
  5. Do one of these actions:
     - These conditionals can call methods of the original class when the value is not `null`. If so, override these methods in the null class. Put the code of the `else` part of the condition into the overrides. Then you can remove the full conditional, and polymorphism gives the different behavior.
     - Sometimes this is not so simple, and you cannot override the methods. Then try to move the operations for the `null` case to new methods in the null object. Use calls to these new methods as the default operations, in place of the old code in the `else` part.
- **Example**:

  Before:

  ```text
  if session.account == null
      limit = Limits.standard()
  else
      limit = session.account.getLimit()
  ```

  After:

  ```text
  class NoAccount extends Account
      function isNull()
          return true
      function getLimit()
          return Limits.standard()

  account = session.account or new NoAccount()
  limit = account.getLimit()
  ```

- **Drawbacks**:
  - To remove the conditionals, you must create one more new class.
- **Related**:
  - Similar: [Replace Conditional with Polymorphism](#replace-conditional-with-polymorphism)
- **Fixes smells**: [Switch Statements](../smells.md#switch-statements), [Temporary Field](../smells.md#temporary-field)
- **Source**: <https://refactoring.guru/introduce-null-object>

## Introduce Assertion

- **Problem**: A part of the code works correctly only when some conditions or values are true.
- **Solution**: Write each of these assumptions as an explicit assertion.
- **Why**:
  - A part of the code can assume something. Examples are the current state of an object, or the value of a parameter or a local variable. Usually such an assumption is always true, unless an error occurs.
  - Make these assumptions visible with assertions. Like type hints on method parameters, assertions can act as live documentation of the code.
  - To find where the code needs assertions, look for comments that describe the conditions for a method to work.
- **Steps**:
  1. When you find a condition that the code assumes, add an assertion for that condition.
  2. The assertion must not change the behavior of the program.
  3. Do not add assertions for everything in the code. Check only the conditions that the code needs to work correctly. If the code works normally when an assertion is false, you can safely remove that assertion.
- **Example**:

  Before:

  ```text
  function discountRate(member)
      // a member has a tier or a referral code
      if member.tier != NONE
          return tierRate(member.tier)
      return referralRate(member.referralCode)
  ```

  After:

  ```text
  function discountRate(member)
      assert member.tier != NONE or member.referralCode != none
      if member.tier != NONE
          return tierRate(member.tier)
      return referralRate(member.referralCode)
  ```

- **Benefits**:
  - An assumption can be false and make the code give a wrong result. Then it is better to stop execution before fatal effects and data corruption occur.
  - A false assumption also shows that you did not write a necessary test when you planned the tests of the program.
- **Drawbacks**:
  - Sometimes an exception is a better choice than a simple assertion. Then select the necessary exception class, and let the remaining code handle the exception correctly.
  - An exception is better than an assertion when actions of the user or the system can cause it and you can handle it.
  - Ordinary exceptions without a name that no code handles are in effect the same as simple assertions. You do not handle them, and only a program bug can cause them.
- **Fixes smells**: [Comments](../smells.md#comments)
- **Source**: <https://refactoring.guru/introduce-assertion>
