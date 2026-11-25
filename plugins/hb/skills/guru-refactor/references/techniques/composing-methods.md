# Composing Methods

> **Source**: a paraphrase of <https://refactoring.guru/refactoring/techniques/composing-methods> and the page of each technique. This file copies no text. Each entry gives the link to its source page.

Many refactorings make the structure of methods correct. In most cases, methods that are too long are the main source of problems. The code in such a method hides the logic of the method. Thus it is very difficult to understand the method, and it is even more difficult to change it. The techniques in this group make methods simpler, remove duplicate code, and prepare the code for later improvements.

Each **Fixes smells** item names a smell in [../smells.md](../smells.md).

## Contents

- [Extract Method](#extract-method)
- [Inline Method](#inline-method)
- [Extract Variable](#extract-variable)
- [Inline Temp](#inline-temp)
- [Replace Temp with Query](#replace-temp-with-query)
- [Split Temporary Variable](#split-temporary-variable)
- [Remove Assignments to Parameters](#remove-assignments-to-parameters)
- [Replace Method with Method Object](#replace-method-with-method-object)
- [Substitute Algorithm](#substitute-algorithm)

## Extract Method

- **Problem**: A fragment of code in a method can be a group of its own.
- **Solution**: Move the fragment to a new method or function. Put a call to the new method where the fragment was.
- **Why**:
  - A method with more lines is harder to understand. This is the main reason for the technique.
  - Many other techniques use this technique as one of their steps.
- **Steps**:
  1. Create a new method. Give it a name that shows its purpose.
  2. Copy the fragment to the new method. Then replace the fragment with a call to the new method.
  3. Find all variables that the fragment uses. If the fragment declares a variable and no code after the fragment uses it, do not change it. It becomes a local variable of the new method.
  4. If code before the fragment declares a variable, pass the variable to the new method as a parameter. Sometimes [Replace Temp with Query](#replace-temp-with-query) removes such a variable more easily.
  5. If the fragment changes a local variable, find out if the main method needs the changed value later. If it does, return the value from the new method to the main method.
- **Example**:

  Before:

  ```text
  function sendInvoice(order)
      total = 0
      for line in order.lines
          total = total + line.price * line.count
      mail(order.email, "Total: " + total)
  ```

  After:

  ```text
  function sendInvoice(order)
      mail(order.email, "Total: " + orderTotal(order))

  function orderTotal(order)
      total = 0
      for line in order.lines
          total = total + line.price * line.count
      return total
  ```

- **Benefits**:
  - The code is easier to read, if the name of the new method describes its purpose. Examples are `createOrder()` and `renderCustomerInfo()`.
  - The code has fewer duplicates. Other places in the program can frequently call the new method and not repeat its code.
  - The technique isolates independent parts of the code. Thus errors, such as a change to the wrong variable, are less likely.
- **Related**:
  - Opposite: [Inline Method](#inline-method)
  - Similar: [Move Method](moving-features-between-objects.md#move-method)
  - Helps: [Introduce Parameter Object](simplifying-method-calls.md#introduce-parameter-object), [Form Template Method](dealing-with-generalization.md#form-template-method), [Parameterize Method](simplifying-method-calls.md#parameterize-method)
- **Fixes smells**: [Duplicate Code](../smells.md#duplicate-code), [Long Method](../smells.md#long-method), [Feature Envy](../smells.md#feature-envy), [Switch Statements](../smells.md#switch-statements), [Message Chains](../smells.md#message-chains), [Comments](../smells.md#comments), [Data Class](../smells.md#data-class)
- **Source**: <https://refactoring.guru/extract-method>

## Inline Method

- **Problem**: The body of a method is easier to understand than the method itself.
- **Solution**: Replace each call to the method with the body of the method. Then remove the method.
- **Why**:
  - A method that only delegates to a different method is not a problem by itself. But many such methods make a confusing structure that is hard to follow.
  - Frequently, a method is not too short at first. It can become too short after changes to the program. Remove the methods that have no use now.
- **Steps**:
  1. Make sure that no subclass overrides the method. If a subclass overrides it, do not use this technique.
  2. Find each call to the method. Put the body of the method in place of each call.
  3. Remove the method.
- **Example**:

  Before:

  ```text
  function canVote(person)
      return isAdult(person)

  function isAdult(person)
      return person.age >= 18
  ```

  After:

  ```text
  function canVote(person)
      return person.age >= 18
  ```

- **Benefits**:
  - The code has fewer unnecessary methods. Thus the code is easier to understand.
- **Related**:
  - Opposite: [Extract Method](#extract-method)
- **Fixes smells**: [Speculative Generality](../smells.md#speculative-generality)
- **Source**: <https://refactoring.guru/inline-method>

## Extract Variable

- **Problem**: An expression is hard to understand.
- **Solution**: Put the result of the expression, or the results of its parts, in separate variables. Give each variable a name that explains its value.
- **Why**:
  - The main reason is to make a complex expression easier to understand. The technique divides the expression into intermediate parts. Examples of such parts:
    - The condition of an `if()` operator, or one part of a `?:` operator in a language that comes from C
    - A long arithmetic expression with no intermediate results
    - Long lines that have many parts
  - If other places in the code use the same expression, this technique can be the first step of [Extract Method](#extract-method).
- **Steps**:
  1. Add a line before the expression. Declare a new variable on that line. Assign a part of the complex expression to the variable.
  2. Use the new variable in place of that part of the expression.
  3. Do steps 1 and 2 again for each complex part of the expression.
- **Example**:

  Before:

  ```text
  function checkEntry(guest)
      if guest.age >= 18 and guest.hasTicket and not guest.banned
          admit(guest)
      else
          refuse(guest)
  ```

  After:

  ```text
  function checkEntry(guest)
      isAdult = guest.age >= 18
      isAllowed = guest.hasTicket and not guest.banned
      if isAdult and isAllowed
          admit(guest)
      else
          refuse(guest)
  ```

- **Benefits**:
  - The code is easier to read. Give each new variable a name that clearly shows its purpose, such as `customerTaxValue`, `cityUnemploymentRate`, or `clientSalutationString`. Then the code needs fewer long comments.
- **Drawbacks**:
  - The code has more variables. The easier reading of the code balances this cost.
  - A compiler most likely optimizes a conditional expression to do the smallest number of calculations. For example, in `if (a() || b())`, the program does not call `b` when `a` returns `true`. The result is `true` for each return value of `b`.
  - If you put the parts of such an expression in variables, the program always calls both methods. This can decrease the performance of the program, especially when the methods do much work.
- **Related**:
  - Opposite: [Inline Temp](#inline-temp)
  - Similar: [Extract Method](#extract-method)
- **Fixes smells**: [Comments](../smells.md#comments)
- **Source**: <https://refactoring.guru/extract-variable>

## Inline Temp

- **Problem**: A temporary variable gets the result of a simple expression. The variable has no other purpose.
- **Solution**: Replace each reference to the variable with the expression.
- **Why**:
  - Almost always, this technique is a step of [Replace Temp with Query](#replace-temp-with-query), or it prepares the code for [Extract Method](#extract-method).
- **Steps**:
  1. Find each place that uses the variable. At each place, use the assigned expression in place of the variable.
  2. Remove the declaration of the variable and the line that assigns its value.
- **Example**:

  Before:

  ```text
  function label(queue)
      waiting = queue.length()
      if waiting > 25
          return "busy"
      return "free"
  ```

  After:

  ```text
  function label(queue)
      if queue.length() > 25
          return "busy"
      return "free"
  ```

- **Benefits**:
  - The technique alone gives almost no benefit. But if the variable gets the result of a method, the removal of the unnecessary variable can make the program slightly easier to read.
- **Drawbacks**:
  - Sometimes a variable that looks useless keeps the result of a slow operation for use several times. Before you use this technique, make sure that the simpler code does not make the program slower.
- **Related**:
  - Helps: [Replace Temp with Query](#replace-temp-with-query), [Extract Method](#extract-method)
- **Source**: <https://refactoring.guru/inline-temp>

## Replace Temp with Query

- **Problem**: A local variable keeps the result of an expression for later use in the code.
- **Solution**: Move the full expression to a new method that returns the result. Call that method in place of the variable. If necessary, use the new method in other methods too.
- **Why**:
  - The technique can prepare a part of a very long method for [Extract Method](#extract-method).
  - Sometimes other methods contain the same expression. This is one reason to make a shared method.
- **Steps**:
  1. Make sure that the method assigns a value to the variable one time only. If not, use [Split Temporary Variable](#split-temporary-variable). Then the variable keeps only the result of the expression.
  2. Use [Extract Method](#extract-method) to move the expression to a new method. Make sure that the new method only returns a value and keeps the object state unchanged. If the method changes the visible state of the object, use [Separate Query from Modifier](simplifying-method-calls.md#separate-query-from-modifier).
  3. Replace the variable with a call to the new method.
- **Example**:

  Before:

  ```text
  function finalPrice(cart)
      discount = cart.subtotal * 0.1
      log("Discount: " + discount)
      return cart.subtotal - discount
  ```

  After:

  ```text
  function finalPrice(cart)
      log("Discount: " + discount(cart))
      return cart.subtotal - discount(cart)

  function discount(cart)
      return cart.subtotal * 0.1
  ```

- **Benefits**:
  - The code is easier to read. For example, the name `getTax()` shows its purpose much better than the line `orderPrice() * 0.2`.
  - The code is shorter if more than one method contains the replaced line, because the duplicates go away.
- **Drawbacks**:
  - The calls to the new method can make the code slower. With fast modern processors and good compilers, this cost is almost always very small. In comparison, the easier reading and the reuse of the method are very clear benefits.
  - If the variable keeps the result of an expression that takes much time, you can stop the technique at one point. That point is after you move the expression to a new method.
- **Related**:
  - Similar: [Extract Method](#extract-method)
- **Fixes smells**: [Long Method](../smells.md#long-method), [Duplicate Code](../smells.md#duplicate-code)
- **Source**: <https://refactoring.guru/replace-temp-with-query>

## Split Temporary Variable

- **Problem**: A method uses one local variable to keep different intermediate values. This does not apply to loop variables.
- **Solution**: Use a different variable for each value. Each variable should have one purpose only.
- **Why**:
  - Sometimes a function uses one variable again for different purposes that are not related. Then problems will certainly occur when you change that code. You must check each use of the variable to make sure that it contains the correct value.
- **Steps**:
  1. Find the first place where the code gives a value to the variable. At that place, rename the variable. Use a name that agrees with the assigned value.
  2. Use the new name in place of the old name where the code uses this value.
  3. As necessary, do steps 1 and 2 again for each place where the code assigns a different value to the variable.
- **Example**:

  Before:

  ```text
  function tripReport(trip)
      value = trip.distance / trip.hours
      print("Speed: " + value)
      value = trip.fuel / trip.distance
      print("Fuel rate: " + value)
  ```

  After:

  ```text
  function tripReport(trip)
      speed = trip.distance / trip.hours
      print("Speed: " + speed)
      fuelRate = trip.fuel / trip.distance
      print("Fuel rate: " + fuelRate)
  ```

- **Benefits**:
  - Each part of the code should have one purpose only. Then the code is much easier to maintain, because you can replace one item with no risk of unexpected effects.
  - The code is easier to read. A variable that someone made quickly long ago probably has a name that explains nothing, such as `k`, `a2`, or `value`. Give the new variables clear names, such as `customerTaxValue`, `cityUnemploymentRate`, or `clientSalutationString`.
  - The technique is useful if you expect to use [Extract Method](#extract-method) later.
- **Related**:
  - Opposite: [Inline Temp](#inline-temp)
  - Similar: [Extract Variable](#extract-variable), [Remove Assignments to Parameters](#remove-assignments-to-parameters)
  - Helps: [Extract Method](#extract-method)
- **Source**: <https://refactoring.guru/split-temporary-variable>

## Remove Assignments to Parameters

- **Problem**: The body of a method assigns a value to a parameter.
- **Solution**: Use a local variable in place of the parameter.
- **Why**:
  - The reasons are the same as the reasons for [Split Temporary Variable](#split-temporary-variable). The difference is that the value is in a parameter, not in a local variable.
  - If the language passes the parameter by reference, a change to the parameter in the method also changes the argument of the caller. This occurs frequently by accident and causes bad effects. In a language that usually passes parameters by value, this practice can still confuse developers who do not expect it.
  - If the code assigns many different values to one parameter, it is difficult to know the data in the parameter at a given time. The problem is worse when documentation describes the parameter, but its real value in the method can differ from the expected value.
- **Steps**:
  1. Create a local variable. Assign the initial value of the parameter to it.
  2. In all code of the method after this line, replace the parameter with the new local variable.
- **Example**:

  Before:

  ```text
  function applyFee(amount, isMember)
      if not isMember
          amount = amount + 5
      if amount > 100
          amount = amount * 0.95
      return amount
  ```

  After:

  ```text
  function applyFee(amount, isMember)
      total = amount
      if not isMember
          total = total + 5
      if total > 100
          total = total * 0.95
      return total
  ```

- **Benefits**:
  - Each part of the program should have one purpose only. Then later maintenance of the code is much easier, because you can safely replace code with no side effects.
  - The technique helps you move repeated code to separate methods with [Extract Method](#extract-method).
- **Related**:
  - Similar: [Split Temporary Variable](#split-temporary-variable)
  - Helps: [Extract Method](#extract-method)
- **Source**: <https://refactoring.guru/remove-assignments-to-parameters>

## Replace Method with Method Object

- **Problem**: A long method has local variables that are so mixed together that you cannot apply [Extract Method](#extract-method).
- **Solution**: Change the method into a separate class. The local variables become fields of that class. Then divide the method into several methods in the same class.
- **Why**:
  - The method is too long. You cannot divide it, because its many local variables are hard to separate from each other.
  - The first step moves the full method into a separate class. It changes the local variables into fields of the class.
  - This step isolates the problem at the level of the class. It also prepares the division of the large method into smaller methods. The purpose of the original class would not include these smaller methods in any case.
- **Steps**:
  1. Create a new class. Give it a name that comes from the purpose of the method.
  2. Add a private field to the new class. This field keeps a reference to an instance of the original class. If necessary, the new class can use this field to get data from the original class.
  3. For each local variable of the method, add one more private field.
  4. Create a constructor that takes the value of each local variable of the method as a parameter. The constructor sets the related private fields.
  5. Declare the main method of the new class. Copy the body of the original method into it. Replace the local variables with the private fields.
  6. In the original class, replace the body of the original method. The new body creates a method object and calls its main method.
- **Example**:

  Before:

  ```text
  class Report
      method summary(rows, year)
          sum = 0
          count = 0
          for row in rows
              if row.year == year
                  sum = sum + row.amount
                  count = count + 1
          return title + ": " + sum / count
  ```

  After:

  ```text
  class Report
      method summary(rows, year)
          return new SummaryBuilder(this, rows, year).compute()

  class SummaryBuilder
      fields report, rows, year, sum = 0, count = 0
      constructor(report, rows, year)
          store each parameter in its field
      method compute()
          addMatchingRows()
          return report.title + ": " + sum / count
      method addMatchingRows()
          for row in rows where row.year == year
              sum = sum + row.amount
              count = count + 1
  ```

- **Benefits**:
  - When a long method is in its own class, you can stop the growth of the method. You can also divide it into smaller methods in that class. The original class gets no additional utility methods.
- **Drawbacks**:
  - The program gets one more class. This increases the total complexity of the program.
- **Related**:
  - Similar: [Replace Data Value with Object](organizing-data.md#replace-data-value-with-object). That technique does the same thing with fields.
- **Fixes smells**: [Long Method](../smells.md#long-method)
- **Source**: <https://refactoring.guru/replace-method-with-method-object>

## Substitute Algorithm

- **Problem**: You want to use a new algorithm in place of an existing algorithm.
- **Solution**: In the method that implements the algorithm, replace the body with the new algorithm.
- **Why**:
  - Refactoring in small steps is not the only way to improve a program. Sometimes a method has so many problems that it is easier to remove the method and start again. Possibly you found an algorithm that is much simpler and more efficient. In that case, replace the old algorithm with the new algorithm.
  - Over time, a well-known library or framework can include your algorithm. Then you can remove your own implementation to make maintenance simpler.
  - The requirements of the program can change so much that the existing algorithm cannot do the task.
- **Steps**:
  1. First, make the existing algorithm as simple as possible. Use [Extract Method](#extract-method) to move unimportant code to other methods. An algorithm with fewer moving parts is easier to replace.
  2. Write the new algorithm in a new method. Put it in place of the old algorithm. Then start to test the program.
  3. If the results are different, go back to the old implementation and compare the two sets of results. Find the causes of the difference. Frequently, an error in the old algorithm is the cause. But it is more likely that the new algorithm has a defect.
  4. When all tests pass, remove the old algorithm.
- **Example**:

  Before:

  ```text
  function hasDuplicates(items)
      for i from 0 to items.length - 1
          for j from i + 1 to items.length - 1
              if items[i] == items[j]
                  return true
      return false
  ```

  After:

  ```text
  function hasDuplicates(items)
      seen = new Set()
      for item in items
          if seen.contains(item)
              return true
          seen.add(item)
      return false
  ```

- **Fixes smells**: [Duplicate Code](../smells.md#duplicate-code), [Long Method](../smells.md#long-method)
- **Source**: <https://refactoring.guru/substitute-algorithm>
