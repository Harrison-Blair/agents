# Simplifying Method Calls

> **Source**: a paraphrase of <https://refactoring.guru/refactoring/techniques/simplifying-method-calls> and the page of each technique. This file copies no text. Each entry gives the link to its source page.

With these techniques, method calls become simpler and clearer. As a result, the interfaces through which classes interact also become simpler.

Each **Fixes smells** item names a smell in [../smells.md](../smells.md).

## Contents

- [Add Parameter](#add-parameter)
- [Remove Parameter](#remove-parameter)
- [Rename Method](#rename-method)
- [Separate Query from Modifier](#separate-query-from-modifier)
- [Parameterize Method](#parameterize-method)
- [Introduce Parameter Object](#introduce-parameter-object)
- [Preserve Whole Object](#preserve-whole-object)
- [Remove Setting Method](#remove-setting-method)
- [Replace Parameter with Explicit Methods](#replace-parameter-with-explicit-methods)
- [Replace Parameter with Method Call](#replace-parameter-with-method-call)
- [Hide Method](#hide-method)
- [Replace Constructor with Factory Method](#replace-constructor-with-factory-method)
- [Replace Error Code with Exception](#replace-error-code-with-exception)
- [Replace Exception with Test](#replace-exception-with-test)

## Add Parameter

- **Problem**: A method does not have sufficient data for some actions.
- **Solution**: Add a new parameter that gives the necessary data to the method.
- **Why**:
  - You must change a method. The change needs information or data that the method did not have before.
- **Steps**:
  1. Find out if a superclass or a subclass also defines the method. If so, do all the steps in these classes too.
  2. The next step keeps the program working during the refactoring. Copy the old method to create a new method, and add the necessary parameter to the new method. Change the old method so that its only code calls the new method. You can give any value to the new parameter, for example `null` for objects or zero for numbers.
  3. Make each reference to the old method refer to the new method.
  4. Remove the old method. When the old method belongs to a public interface, you cannot remove it. Then mark it as deprecated.
- **Example**:

  Before:

  ```text
  class Warehouse
      field items
      function stockLevel(item)
      function reorder(item)
  ```

  After:

  ```text
  class Warehouse
      field items
      function stockLevel(item, onDate)
      function reorder(item)
  ```

- **Benefits**:
  - You can add a new parameter or a new private field that holds the data for the method. A parameter is better for occasional or frequently changing data that an object has no reason to keep all the time. In that case, the refactoring is worth the work.
  - In other cases, add a private field. Fill it with the necessary data before you call the method.
- **Drawbacks**:
  - It is always easier to add a parameter than to remove one. Thus parameter lists frequently grow to very large sizes. This smell is [Long Parameter List](../smells.md#long-parameter-list).
  - A need for a new parameter sometimes shows that the class does not contain the necessary data. Or it shows that the existing parameters do not contain the related data. The best solution for both problems is to think about a move of data to the main class. Other classes whose objects the method can already access are also possible destinations.
- **Related**:
  - Opposite: [Remove Parameter](#remove-parameter)
  - Similar: [Rename Method](#rename-method)
  - Helps: [Introduce Parameter Object](#introduce-parameter-object)
- **Source**: <https://refactoring.guru/add-parameter>

## Remove Parameter

- **Problem**: The body of a method does not use one of its parameters.
- **Solution**: Remove the parameter that the method does not use.
- **Why**:
  - For each parameter in a method call, the programmer who reads the call must find out what information the parameter holds. If the method body does not use the parameter at all, this work gives nothing.
  - Also, each additional parameter is more code that must run.
  - Sometimes programmers add a parameter for a possible future change to the method. But experience shows that it is better to add a parameter only when it is really necessary. Expected changes often do not occur.
  - Do not use the technique if subclasses or a superclass implement the method differently and these implementations use the parameter. Keep the parameter then.
- **Steps**:
  1. Find out if a superclass or a subclass defines the method. If so, does that implementation use the parameter? If one of these implementations uses it, do not continue with this technique.
  2. The next step keeps the program working during the refactoring. Copy the old method to create a new method, and remove the parameter from the new method. Change the old method so that its only code calls the new method.
  3. Make each reference to the old method refer to the new method.
  4. Remove the old method. When the old method belongs to a public interface, do not do this step. Mark the old method as deprecated instead.
- **Example**:

  Before:

  ```text
  class Invoice
      field lines
      function total(currency, printer)
      function send()
  ```

  After:

  ```text
  class Invoice
      field lines
      function total(currency)
      function send()
  ```

- **Benefits**:
  - A method has only the parameters that it really needs.
- **Related**:
  - Opposite: [Add Parameter](#add-parameter)
  - Similar: [Rename Method](#rename-method)
  - Helps: [Replace Parameter with Method Call](#replace-parameter-with-method-call)
- **Fixes smells**: [Speculative Generality](../smells.md#speculative-generality)
- **Source**: <https://refactoring.guru/remove-parameter>

## Rename Method

- **Problem**: The name of a method does not tell what the method does.
- **Solution**: Give the method a new name.
- **Why**:
  - Possibly the method had a bad name from the start. For example, someone wrote the method quickly and did not think carefully about its name.
  - Or possibly the name was good at first. Then the method got more functions, and the name stopped describing it well.
- **Steps**:
  1. Find out if a superclass or a subclass defines the method. If so, you must do all the steps in these classes too.
  2. The next step keeps the program working during the refactoring. Create a new method with the new name, and put a copy of the old code in it. Remove all the code of the old method. In its place, put a call to the new method.
  3. Make each reference to the old method refer to the new method.
  4. Remove the old method. When the old method belongs to a public interface, do not do this step. Mark the old method as deprecated instead.
- **Example**:

  Before:

  ```text
  class Report
      field rows
      function doIt()
      function pages()
  ```

  After:

  ```text
  class Report
      field rows
      function exportAsPdf()
      function pages()
  ```

- **Benefits**:
  - The code is easier to read. Select a new name that shows what the method does. Examples are `sendReminder()` and `calculateTax()`.
- **Related**:
  - Similar: [Add Parameter](#add-parameter), [Remove Parameter](#remove-parameter)
- **Fixes smells**: [Alternative Classes with Different Interfaces](../smells.md#alternative-classes-with-different-interfaces), [Comments](../smells.md#comments)
- **Source**: <https://refactoring.guru/rename-method>

## Separate Query from Modifier

- **Problem**: A method returns a value, and it also changes the state of an object.
- **Solution**: Make two methods from the method. One method returns the value. The other method changes the object.
- **Why**:
  - This technique applies the CQRS principle (Command and Query Responsibility Segregation). The principle says that code that gets data must be separate from code that changes the state of an object.
  - Code that gets data is a query. Code that changes the visible state of an object is a modifier. When one method is both, you cannot get data without a change to the state. You ask a question, and the question can change the answer while you get it.
  - The problem is worse when the caller of the query possibly does not know about the side effects of the method. This often causes runtime errors.
  - Side effects are dangerous only when a modifier changes state that code outside the object can see. Examples are fields that the public interface of the object makes available, records in a database, and files. A modifier that only caches a complex operation in a private field of a class can hardly cause side effects.
- **Steps**:
  1. Create a new query method that returns the value that the original method returned.
  2. Make the original method return the result of the new query method, and nothing else.
  3. At each place that calls the original method, call the query method in its place. Put a call to the modifier method on the line immediately before it. This prevents side effects when the condition of a conditional operator or a loop used the original method.
  4. Remove the code that returns a value from the original method. The original method is now a correct modifier method.
- **Example**:

  Before:

  ```text
  class PrintQueue
      field jobs
      function takeNextAndCountRest()
      function add(job)
  ```

  After:

  ```text
  class PrintQueue
      field jobs
      function remainingCount()
      function takeNext()
      function add(job)
  ```

- **Benefits**:
  - You can call a query that does not change the state of the program as many times as you want. The calls themselves do not cause unexpected changes in the result.
- **Drawbacks**:
  - Sometimes it is convenient to get data after a command. For example, when you delete records from a database, you want the number of deleted rows.
- **Related**:
  - Helps: [Replace Temp with Query](composing-methods.md#replace-temp-with-query)
- **Source**: <https://refactoring.guru/separate-query-from-modifier>

## Parameterize Method

- **Problem**: Many methods do similar actions. The only differences are internal values, numbers, or operations.
- **Solution**: Merge these methods into one method. Give it a parameter for the special value.
- **Why**:
  - Similar methods probably contain duplicate code, with all the usual effects of duplicate code.
  - Also, each new variant of this function needs one more method. With a parameter, you can call the existing method with a different value.
- **Steps**:
  1. Use [Extract Method](composing-methods.md#extract-method) to create a new method with a parameter. Move the code that is the same in all the methods to it. Sometimes only a part of the methods is the same. Then extract only that part to the new method.
  2. Use the parameter in the new method in place of the special value.
  3. For each old method, find its calls. Replace them with calls to the new method that give the parameter. Then remove the old method.
- **Example**:

  Before:

  ```text
  class Thermostat
      field target
      function warmOneStep()
      function warmThreeSteps()
      function warmSixSteps()
  ```

  After:

  ```text
  class Thermostat
      field target
      function warm(steps)
  ```

- **Drawbacks**:
  - Sometimes programmers take this technique too far. The result is one long and complex shared method in place of many simpler methods.
  - Be careful when you move the switching on and off of a function to a parameter. This can eventually create a large conditional operator. That operator then needs [Replace Parameter with Explicit Methods](#replace-parameter-with-explicit-methods).
- **Related**:
  - Opposite: [Replace Parameter with Explicit Methods](#replace-parameter-with-explicit-methods)
  - Similar: [Extract Method](composing-methods.md#extract-method), [Form Template Method](dealing-with-generalization.md#form-template-method)
- **Fixes smells**: [Duplicate Code](../smells.md#duplicate-code)
- **Source**: <https://refactoring.guru/parameterize-method>

## Introduce Parameter Object

- **Problem**: Methods contain a group of parameters that repeats.
- **Solution**: Replace the group with one object.
- **Why**:
  - Many methods frequently have the same groups of parameters. This duplicates the parameters and the related operations.
  - When you put the parameters in one class, you can also move the methods that handle this data to that class. Then the other methods no longer contain this code.
- **Steps**:
  1. Create a new class for the group of parameters. Make the class immutable.
  2. Use [Add Parameter](#add-parameter) on the method that you refactor. The new parameter receives the parameter object. In all calls, give it an object that you make from the old parameters.
  3. Remove the old parameters from the method one at a time. In the code, use fields of the parameter object in their place. After each replacement, test the program.
  4. Then find out if a part of the method, or sometimes the full method, should move to the class of the parameter object. If so, use [Move Method](moving-features-between-objects.md#move-method) or [Extract Method](composing-methods.md#extract-method).
- **Example**:

  Before:

  ```text
  class Courier
      function quote(street, city, postcode)
      function book(street, city, postcode, day)
      function serves(street, city, postcode)
  ```

  After:

  ```text
  class Courier
      function quote(address)
      function book(address, day)
      function serves(address)

  class Address
      field street
      field city
      field postcode
  ```

- **Benefits**:
  - The code is easier to read. In place of a mixed set of parameters, you see one object with a clear name.
  - Groups of identical parameters at many places are a type of duplicate code. No identical code runs, but identical groups of parameters and arguments occur again and again.
- **Drawbacks**:
  - You can move only data to the new class and plan no move of behaviors or related operations to it. Then the new class starts to become a [Data Class](../smells.md#data-class).
- **Related**:
  - Similar: [Preserve Whole Object](#preserve-whole-object)
- **Fixes smells**: [Long Parameter List](../smells.md#long-parameter-list), [Data Clumps](../smells.md#data-clumps), [Primitive Obsession](../smells.md#primitive-obsession), [Long Method](../smells.md#long-method)
- **Source**: <https://refactoring.guru/introduce-parameter-object>

## Preserve Whole Object

- **Problem**: You get some values from an object. Then you give them to a method as parameters.
- **Solution**: Try to give the full object to the method in place of the values.
- **Why**:
  - Before each call to the method, the code must call the methods of the future parameter object. These methods can change, or the method can need a different quantity of data. Then you must carefully find many such places in the program and change each of them.
  - After this technique, the code that gets all the necessary data is in one place: the method itself.
- **Steps**:
  1. Add a parameter to the method for the object that has the necessary values.
  2. Remove the old parameters from the method one at a time. In their place, call the related methods of the parameter object. After each replacement, test the program.
  3. Remove the code before the method call that got the values from the parameter object.
- **Example**:

  Before:

  ```text
  width = box.width()
  height = box.height()
  depth = box.depth()
  if shelf.canHold(width, height, depth)
      shelf.store(box)
  ```

  After:

  ```text
  if shelf.canHold(box)
      shelf.store(box)

  function canHold(box)
      return box.width() <= width and box.height() <= height and box.depth() <= depth
  ```

- **Benefits**:
  - In place of a mixed set of parameters, you see one object with a clear name.
  - When the method must get more data from the object, you change only the method. You do not change all the places that call it.
- **Drawbacks**:
  - Sometimes the method becomes less flexible. Before, it could get data from many different sources. Now only objects with a specific interface can use it.
- **Related**:
  - Similar: [Introduce Parameter Object](#introduce-parameter-object), [Replace Parameter with Method Call](#replace-parameter-with-method-call)
- **Fixes smells**: [Primitive Obsession](../smells.md#primitive-obsession), [Long Parameter List](../smells.md#long-parameter-list), [Long Method](../smells.md#long-method), [Data Clumps](../smells.md#data-clumps)
- **Source**: <https://refactoring.guru/preserve-whole-object>

## Remove Setting Method

- **Problem**: A field should get its value only at creation. After that, the value should never change.
- **Solution**: Remove the methods that set the value of the field.
- **Why**:
  - You want to prevent all changes to the value of a field.
- **Steps**:
  1. Only the constructor should be able to change the value of the field. If the constructor has no parameter for the value, add one.
  2. Find all calls to the setter:
     - Sometimes a setter call comes immediately after the constructor call of the current class. Then give the argument of the setter to the constructor call. Remove the setter call.
     - In the constructor, replace setter calls with direct access to the field.
  3. Remove the setter.
- **Example**:

  Before:

  ```text
  class Sensor
      field serialNumber
      constructor()
      function setSerialNumber(value)
  ```

  After:

  ```text
  class Sensor
      field serialNumber
      constructor(serialNumber)
          this.serialNumber = serialNumber
  ```

- **Related**:
  - Helps: [Change Reference to Value](organizing-data.md#change-reference-to-value)
- **Source**: <https://refactoring.guru/remove-setting-method>

## Replace Parameter with Explicit Methods

- **Problem**: A method has parts. The value of a parameter selects the part that runs.
- **Solution**: Move each part of the method to its own method. Call these methods in place of the original method.
- **Why**:
  - A method with variants that depend on a parameter became very large. Each branch runs non-trivial code. Programmers add new variants very rarely.
  - Do not use the technique if the method rarely changes and gets no new variants.
- **Steps**:
  1. Create a separate method for each variant of the method. In the main method, call these methods from the value of the parameter.
  2. Find all calls to the original method. At each call, put a call to one of the new variant methods.
  3. Remove the original method after the last call to it is gone.
- **Example**:

  Before:

  ```text
  function adjust(setting, value)
      if setting == "brightness"
          screen.brightness = value
      else if setting == "volume"
          speaker.volume = value

  device.adjust("volume", 7)
  ```

  After:

  ```text
  function setBrightness(value)
      screen.brightness = value
  function setVolume(value)
      speaker.volume = value

  device.setVolume(7)
  ```

- **Benefits**:
  - The code is easier to read. The purpose of `openValve()` is much easier to understand than the purpose of `setState("valveOpen", true)`.
- **Related**:
  - Opposite: [Parameterize Method](#parameterize-method)
  - Similar: [Replace Conditional with Polymorphism](simplifying-conditional-expressions.md#replace-conditional-with-polymorphism)
- **Fixes smells**: [Switch Statements](../smells.md#switch-statements), [Long Method](../smells.md#long-method)
- **Source**: <https://refactoring.guru/replace-parameter-with-explicit-methods>

## Replace Parameter with Method Call

- **Problem**: The code calls a query method and gives its result to a different method as a parameter. But that method could call the query itself.
- **Solution**: Try to put the query call in the body of the method, in place of the parameter.
- **Why**:
  - A long parameter list is hard to understand.
  - Also, calls to such methods often look like a series of cascading calculations of values. These calculations are hard to follow, but the code must give their results to the method.
  - If a method call can calculate the value of a parameter, make that call inside the method itself. Then remove the parameter.
- **Steps**:
  1. Make sure that the code that gets the value does not use parameters of the current method. These parameters are not available inside a different method. If the code uses them, you cannot move the code.
  2. If the code is more complex than one call to a method or a function, use [Extract Method](composing-methods.md#extract-method). Put the code in a new method so that the call is simple.
  3. In the main method, use calls to the value-getting method in place of each reference to the parameter.
  4. Use [Remove Parameter](#remove-parameter) to remove the parameter that the method no longer uses.
- **Example**:

  Before:

  ```text
  user = session.currentUser()
  entry = auditEntry(action, user)

  function auditEntry(action, user)
      return { action: action, by: user.name, at: clock.now() }
  ```

  After:

  ```text
  entry = auditEntry(action)

  function auditEntry(action)
      user = session.currentUser()
      return { action: action, by: user.name, at: clock.now() }
  ```

- **Benefits**:
  - The code loses unnecessary parameters, and the method calls become simpler.
  - Programmers often add such parameters for possible future needs, not for the current project. These needs possibly never occur.
- **Drawbacks**:
  - You possibly need the parameter later for a different purpose. Then you must write the method again.
- **Source**: <https://refactoring.guru/replace-parameter-with-method-call>

## Hide Method

- **Problem**: Other classes do not use a method, or only the class hierarchy of the method uses it.
- **Solution**: Make the method private or protected.
- **Why**:
  - Frequently, the need to hide getters and setters comes from a richer interface that gives more behavior. This occurs especially when the class at first did little more than encapsulate data.
  - When you add new behavior to the class, you can find that some public getters and setters are no longer necessary. Then you can hide them.
  - If you make a getter or a setter private and access the variable directly, you can remove the getter or the setter.
- **Steps**:
  1. Regularly look for methods that can be private. Tools for static analysis of code, and good coverage by unit tests, can help much.
  2. Make each method as private as possible.
- **Example**:

  Before:

  ```text
  class Account
      field balance
      public function applyInterest()
      public function roundToCents(amount)
  ```

  After:

  ```text
  class Account
      field balance
      public function applyInterest()
      private function roundToCents(amount)
  ```

- **Benefits**:
  - With hidden methods, the code can evolve more easily. After a change to a private method, you must only make sure that the current class still works. You know that no other code can use the method.
  - Private methods make it clear that the public interface and the methods that stay public are the important part of the class.
- **Fixes smells**: [Data Class](../smells.md#data-class)
- **Source**: <https://refactoring.guru/hide-method>

## Replace Constructor with Factory Method

- **Problem**: A constructor is complex. It does more than set parameter values in the fields of the object.
- **Solution**: Create a factory method. Use it in place of the constructor calls. This technique implements the [Factory Method](../../../guru-patterns/references/factory-method.md) pattern.
- **Why**:
  - The most obvious reason for this technique relates to [Replace Type Code with Subclasses](organizing-data.md#replace-type-code-with-subclasses).
  - Before that technique, the code created an object and gave it the value of the type code. After it, some subclasses exist, and the value of the type code must select the subclass of each new object. You cannot change the original constructor so that it returns subclass objects. Thus you create a static factory method that returns objects of the necessary classes. Then all calls to the original constructor use the factory method.
  - Factory methods are also useful in other cases where constructors are not sufficient. They can be important for [Change Value to Reference](organizing-data.md#change-value-to-reference). They can also set different modes of creation that the number and types of parameters cannot express.
- **Steps**:
  1. Create a factory method. In it, call the current constructor.
  2. Call the factory method at each place that calls the constructor.
  3. Make the constructor private.
  4. Examine the code of the constructor. Try to find code that does not directly construct an object of the current class. Move that code to the factory method.
- **Example**:

  Before:

  ```text
  class Vehicle
      constructor(kindCode)
          this.kindCode = kindCode

  truck = new Vehicle(TRUCK)
  ```

  After:

  ```text
  class Vehicle
      private constructor()
      static function create(kindCode)
          if kindCode == TRUCK
              return new Truck()
          return new Car()

  truck = Vehicle.create(TRUCK)
  ```

- **Benefits**:
  - A factory method does not always return an instance of its own class. Often it can return one of the subclasses, and the arguments of the method select the subclass.
  - The name of a factory method can be better. It can tell what the method returns and how. An example is `Schedule.forNightShift(depot)`.
  - A factory method can return an object that already exists. A constructor always creates a new instance.
- **Related**:
  - Helps: [Change Value to Reference](organizing-data.md#change-value-to-reference), [Replace Type Code with Subclasses](organizing-data.md#replace-type-code-with-subclasses)
- **Source**: <https://refactoring.guru/replace-constructor-with-factory-method>

## Replace Error Code with Exception

- **Problem**: A method returns a special value to show an error.
- **Solution**: Throw an exception in place of the special value.
- **Why**:
  - Error codes are an obsolete leftover from procedural programming.
  - In modern programming, special classes handle errors. These classes are exceptions. When a problem occurs, the code throws an error, and an exception handler catches it. Then special error-handling code runs. In normal conditions, this code does not run.
- **Steps**:
  1. Try to work on one error code at a time. Then it is easier to remember all the important information and to prevent errors.
  2. Find each caller of the method that gives error codes. Put each call in `try`/`catch` blocks, in place of the check for an error code.
  3. In the method, throw an exception in place of the error code.
  4. Change the method signature so that it shows the exception that the method throws, for example in an `@throws` section.
- **Example**:

  Before:

  ```text
  function reserveSeat(seat)
      if seat.isTaken
          return -1
      seat.owner = currentUser
      return 0

  if reserveSeat(seat) == -1
      showMessage("seat is taken")
  ```

  After:

  ```text
  function reserveSeat(seat)
      if seat.isTaken
          throw SeatTakenError()
      seat.owner = currentUser

  try
      reserveSeat(seat)
  catch SeatTakenError
      showMessage("seat is taken")
  ```

- **Benefits**:
  - The code does not need many conditionals that check different error codes. Exception handlers separate the normal paths of execution from the abnormal paths much more briefly.
  - An exception class can have its own methods. Thus it can contain a part of the error-handling function, for example the sending of error messages.
  - A constructor cannot use error codes, because the only result of a constructor must be a new object. A constructor can use exceptions.
- **Drawbacks**:
  - An exception handler can become a kind of `goto` statement. Do not let this occur.
  - Do not use exceptions to control the execution of code. Throw an exception only to report an error or a critical situation.
- **Source**: <https://refactoring.guru/replace-error-code-with-exception>

## Replace Exception with Test

- **Problem**: The code throws an exception at a place where a simple test is sufficient.
- **Solution**: Replace the exception with a test of a condition.
- **Why**:
  - Exceptions are for irregular behavior that relates to an unexpected error. They should not replace tests.
  - If a simple check of a condition before execution can prevent the exception, use the check. Keep exceptions for real errors.
- **Steps**:
  1. Create a conditional for an edge case. Put it before the `try`/`catch` block.
  2. Move the code of the `catch` section into this conditional.
  3. In the `catch` section, put code that throws a usual exception without a name. Run all the tests.
  4. If the tests throw no exceptions, remove the `try`/`catch` operator.
- **Example**:

  Before:

  ```text
  function average(total, count)
      try
          return total / count
      catch DivisionByZeroError
          return 0
  ```

  After:

  ```text
  function average(total, count)
      if count == 0
          return 0
      return total / count
  ```

- **Benefits**:
  - A simple conditional can sometimes be clearer than code that handles an exception.
- **Related**:
  - Similar: [Replace Error Code with Exception](#replace-error-code-with-exception)
- **Source**: <https://refactoring.guru/replace-exception-with-test>
